import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { analyze } from '@typescript-eslint/scope-manager';
import type { TSESTree } from '@typescript-eslint/types';
import { visitorKeys } from '@typescript-eslint/visitor-keys';
import { isRecord } from '@zgeoff/std';
import type { ESLint } from 'eslint';
import { Linter } from 'eslint';
import { parseSync } from 'oxc-parser';
import buildMaxTestTimeout from '../../build-max-test-timeout.js';
import buildTestBesideModule from '../../build-test-beside-module.js';
import plugin from '../../plugin.js';
import resolveRepoRoot from '../../resolve-repo-root.js';
import type { RuleSettings } from './create-lint-tree.ts';

// each lane's test-file suffix or folder against its limit, as readRigLanes returns them, or null for
// a repo with no rig.config.ts
export type RigLanes = ReadonlyMap<string, number> | null;

const sourceFiles = [
  '**/*.ts',
  '**/*.tsx',
  '**/*.mts',
  '**/*.cts',
  '**/*.js',
  '**/*.jsx',
  '**/*.mjs',
  '**/*.cjs',
];

// these report once per run, and keep the file they chose for each repo while the process lives
const oncePerRunRules = ['zgeoff/feature-folders', 'zgeoff/file-named-for-export'];

const linted = new Set<string>();

export interface VerifiedFile {
  target: string;
  messages: Linter.LintMessage[];
}

// One call is one oxlint run over the targets, in order.
export async function runESLintVerify(
  directory: string,
  targets: readonly string[],
  rules: RuleSettings,
  rigLanes: RigLanes = null,
): Promise<VerifiedFile[]> {
  if (oncePerRunRules.some((rule) => rule in rules)) {
    const tree = resolve(directory);

    // a second run over one tree would drop a report that oxlint makes in every run
    if (linted.has(tree)) {
      throw new Error(`${tree} was linted before; lint a fresh tree`);
    }

    linted.add(tree);
  }

  const zgeoffPlugin = buildZgeoffPlugin(rigLanes);
  const verified: VerifiedFile[] = [];

  for (const target of targets) {
    const path = join(directory, target);

    const linter = new Linter({ cwd: directory });

    const text = await readFile(path, 'utf8');

    const messages = linter.verify(
      text,
      [
        {
          files: sourceFiles,
          languageOptions: {
            parser: { meta: { name: 'oxc-parser' }, parseForESLint: parseWithOxc },
          },
          plugins: { zgeoff: zgeoffPlugin },
          rules: toRulesRecord(rules),
        },
      ],
      { filename: path },
    );

    // ESLint names no rule when it could not parse the file, or would not lint it, such as a file
    // outside the directory; either would read as a file the rules accept
    const unlinted = messages.find((message) => message.ruleId === null);

    if (unlinted !== undefined) {
      throw new Error(`ESLint could not lint ${target}: ${unlinted.message}`);
    }

    verified.push({ target, messages });
  }

  return verified;
}

// plugin.js reads the lanes when it loads, from the rig.config.ts of the test run's own repo, so
// build the two lane rules again with the lanes of the tree under test
function buildZgeoffPlugin(rigLanes: RigLanes): ESLint.Plugin {
  return toESLintPlugin({
    ...plugin,
    rules: {
      ...plugin.rules,
      'max-test-timeout': buildMaxTestTimeout(resolveRepoRoot, rigLanes),
      'test-beside-module': buildTestBesideModule(rigLanes),
    },
  });
}

function toESLintPlugin(value: unknown): ESLint.Plugin {
  if (!isESLintPlugin(value)) {
    throw new TypeError('plugin.js exports no rules ESLint can run');
  }

  return value;
}

// TypeScript reads each rule's meta.type in plugin.js as a string, where ESLint names its values.
function isESLintPlugin(value: unknown): value is ESLint.Plugin {
  return (
    isRecord(value) &&
    isRecord(value['rules']) &&
    Object.values(value['rules']).every(
      (rule) => isRecord(rule) && typeof rule['create'] === 'function',
    )
  );
}

interface ParserOptions {
  readonly filePath?: string;
}

// Parses with oxc, as oxlint does, and adds what ESLint reads that oxc leaves out: each node's line
// and column, and the scopes. The rules read no tokens.
function parseWithOxc(code: string, options: ParserOptions) {
  const result = parseSync(options.filePath ?? 'sample.ts', code, {
    range: true,
    preserveParens: false,
    astType: 'ts',
  });

  const [error] = result.errors;

  if (error !== undefined) {
    throw new SyntaxError(error.message);
  }

  const lineStarts = [0, ...[...code.matchAll(/\n/gu)].map((match) => match.index + 1)];
  const program = toTSESTreeProgram(result.program);

  addLocations(program, lineStarts);

  const comments = result.comments.map((comment) =>
    Object.assign(comment, {
      range: [comment.start, comment.end],
      loc: {
        start: toPosition(comment.start, lineStarts),
        end: toPosition(comment.end, lineStarts),
      },
    }),
  );

  return {
    ast: Object.assign(program, { comments, tokens: [] }),
    scopeManager: analyze(program, { sourceType: program.sourceType }),
    visitorKeys,
  };
}

function toTSESTreeProgram(value: unknown): TSESTree.Program {
  if (!isProgram(value)) {
    throw new TypeError('oxc returned no Program');
  }

  return value;
}

// oxc's own types name its AST; its JSON is the TS-ESTree shape that oxlint hands the rules.
function isProgram(value: unknown): value is TSESTree.Program {
  return isRecord(value) && value['type'] === 'Program' && Array.isArray(value['body']);
}

function addLocations(value: unknown, lineStarts: readonly number[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      addLocations(item, lineStarts);
    }

    return;
  }

  if (!isRecord(value)) {
    return;
  }

  const start = value['start'];
  const end = value['end'];

  if (typeof start === 'number' && typeof end === 'number') {
    value['loc'] = { start: toPosition(start, lineStarts), end: toPosition(end, lineStarts) };
  }

  for (const [key, child] of Object.entries(value)) {
    if (key !== 'loc' && key !== 'range' && key !== 'parent') {
      addLocations(child, lineStarts);
    }
  }
}

function toPosition(offset: number, lineStarts: readonly number[]) {
  const line = lineStarts.findLastIndex((lineStart) => lineStart <= offset);

  return { line: line + 1, column: offset - (lineStarts[line] ?? 0) };
}

function toRulesRecord(rules: RuleSettings): Linter.RulesRecord {
  const record: Linter.RulesRecord = {};

  for (const [name, setting] of Object.entries(rules)) {
    record[name] = toRuleEntry(name, setting);
  }

  return record;
}

function toRuleEntry(name: string, setting: unknown): Linter.RuleEntry {
  if (isSeverity(setting)) {
    return setting;
  }

  const [severity, ...options]: readonly unknown[] = isList(setting) ? setting : [];

  if (!isSeverity(severity)) {
    throw new TypeError(`the setting of ${name} names no severity: ${JSON.stringify(setting)}`);
  }

  return [severity, ...options];
}

function isSeverity(value: unknown): value is Linter.Severity | Linter.StringSeverity {
  return (
    value === 'off' ||
    value === 'warn' ||
    value === 'error' ||
    value === 0 ||
    value === 1 ||
    value === 2
  );
}

function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}
