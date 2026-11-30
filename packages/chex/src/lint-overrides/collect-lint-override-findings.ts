import type { JSONCEntry, JSONCNode } from './parse-jsonc-tree.ts';
import { parseJSONCTree } from './parse-jsonc-tree.ts';
import { stdHelperPaths } from './std-helper-paths.ts';

export interface LintOverrideFinding {
  // Relative to the repo root.
  readonly path: string;

  readonly message: string;
}

export function collectLintOverrideFindings(
  path: string,
  text: string,
  isToolsRepo: boolean,
): LintOverrideFinding[] {
  return collectSettings(parseJSONCTree(path, text), isToolsRepo).map((setting) => ({
    path,
    message: `line ${setting.line} sets ${setting.rule} to ${setting.severity}; ${pickFix(setting.rule)}`,
  }));
}

interface WeakSetting {
  readonly rule: string;
  readonly severity: string;
  readonly line: number;
}

function collectSettings(node: JSONCNode, isToolsRepo: boolean): WeakSetting[] {
  if (node.kind === 'array') {
    return node.items.flatMap((item) => collectSettings(item, isToolsRepo));
  }

  if (node.kind === 'literal') {
    return [];
  }

  const helperOverride = isToolsRepo && isStdHelperFiles(node.entries);

  return node.entries.flatMap((entry) =>
    entry.key === 'rules' && entry.value.kind === 'object'
      ? entry.value.entries.flatMap((rule) => collectWeakSettings(rule, helperOverride))
      : collectSettings(entry.value, isToolsRepo),
  );
}

function isStdHelperFiles(entries: readonly JSONCEntry[]): boolean {
  const files = entries.find((entry) => entry.key === 'files')?.value;

  return (
    files?.kind === 'array' &&
    files.items.length > 0 &&
    files.items.every((item) => item.kind === 'literal' && stdHelperPaths.includes(item.text))
  );
}

// oxlint reads a rule under any plugin prefix, such as `@typescript-eslint/ban-ts-comment`, or under
// its bare name.
const lockedPattern = /^(?:[^/\s]+\/)?(?:consistent-type-assertions|ban-ts-comment)$/u;

const weakSeverities = new Set(['off', 'warn', 'allow', '0', '1']);

const helperRule = 'typescript/consistent-type-assertions';

function collectWeakSettings(entry: JSONCEntry, isHelperOverride: boolean): WeakSetting[] {
  const isRefused = entry.key.startsWith('zgeoff/') || lockedPattern.test(entry.key);
  const severity = pickSeverity(entry.value);

  if (!isRefused || severity === null || !weakSeverities.has(severity)) {
    return [];
  }

  if (isHelperOverride && entry.key === helperRule && severity === 'off') {
    return [];
  }

  return [{ rule: entry.key, severity, line: entry.line }];
}

// the severity is the value, or the first element of an array
function pickSeverity(value: JSONCNode): string | null {
  const first = value.kind === 'array' ? value.items[0] : value;

  return first?.kind === 'literal' ? first.text : null;
}

const optionFixes = new Map([
  ['zgeoff/no-abbreviated-names', 'add the key to the `allowedKeys` option of the rule'],
  ['zgeoff/file-named-for-export', 'add the file to the `loaderFiles` option of the rule'],
  ['zgeoff/function-verb', 'add the name to the `exemptNames` option of the rule'],
  ['zgeoff/verb-contract', 'add the name to the `exemptNames` option of the rule'],
]);

function pickFix(rule: string): string {
  if (lockedPattern.test(rule)) {
    return 'fix the types with a type guard, an annotation, `satisfies`, a schema parse or a `@zgeoff/std` helper, and set no override';
  }

  const optionFix = optionFixes.get(rule);

  if (optionFix !== undefined) {
    return `fix the code, or ${optionFix}; delete the setting`;
  }

  return rule === 'zgeoff/max-test-timeout'
    ? 'fix the slow test, or move it to a slower lane in rig.config.ts; delete the setting'
    : 'fix the code and delete the setting: no override exempts this rule';
}
