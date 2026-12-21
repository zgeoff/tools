import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { analyze } from '@typescript-eslint/scope-manager';
import type { TSESTree } from '@typescript-eslint/types';
import { visitorKeys } from '@typescript-eslint/visitor-keys';
import { isRecord } from '@zgeoff/std';
import type { ESLint } from 'eslint';
import { Linter } from 'eslint';
import { parseSync } from 'oxc-parser';
import plugin from '../../plugin.js';
import type { RuleSettings } from './create-lint-tree.ts';
import type { OxlintRun } from './run-oxlint.ts';

const zgeoffPlugin = toESLintPlugin(plugin);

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

// Prints what oxlint's agent format prints. An oxlint run costs about 220 ms of CPU, mostly starting
// node and loading the plugin; this costs a few. It knows no oxlint-only feature, such as an
// oxlint-disable comment or the config's own checks.
export async function runESLintLinter(
  directory: string,
  target: string,
  rules: RuleSettings,
): Promise<OxlintRun> {
  const path = join(directory, target);

  const linter = new Linter({ cwd: directory });

  const text = await readFile(path, 'utf8');

  const messages = linter.verify(
    text,
    [
      {
        files: sourceFiles,
        languageOptions: { parser: { meta: { name: 'oxc-parser' }, parseForESLint: parseWithOxc } },
        plugins: { zgeoff: zgeoffPlugin },
        rules: toRulesRecord(rules),
      },
    ],
    { filename: path },
  );

  const fatal = messages.find((message) => message.fatal === true);

  if (fatal !== undefined) {
    throw new Error(`ESLint could not parse ${target}: ${fatal.message}`);
  }

  const lines = messages
    .toSorted((left, right) => left.line - right.line || left.column - right.column)
    .map(
      (message) =>
        `${relative(directory, path)}:${message.line}:${message.column}: ${message.severity === 2 ? 'error' : 'warning'} ${String(message.ruleId).replace('/', '(')}): ${message.message}\n`,
    );

  return {
    exitCode: messages.some((message) => message.severity === 2) ? 1 : 0,
    stdout: lines.join(''),
  };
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
