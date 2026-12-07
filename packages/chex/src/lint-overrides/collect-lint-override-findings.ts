import { findLastEntry } from './find-last-entry.ts';
import type { JSONCEntry, JSONCNode } from './parse-jsonc-tree.ts';
import { stdHelperPaths } from './std-helper-paths.ts';
import type { LintOverrideFinding } from './types.ts';

export function collectLintOverrideFindings(
  path: string,
  root: JSONCNode,
  isToolsRepo: boolean,
): LintOverrideFinding[] {
  return collectSettings(root, isToolsRepo).map((setting) => ({
    path,
    message: `line ${setting.line} sets ${setting.rule} to ${setting.severity}; ${pickFix(setting.rule)}`,
  }));
}

interface WeakSetting {
  readonly rule: string;
  readonly severity: string;
  readonly line: number;
}

// oxlint reads the rules of the config root and of each override, and no `rules` key deeper, such as
// one under `settings`
function collectSettings(root: JSONCNode, isToolsRepo: boolean): WeakSetting[] {
  if (root.kind !== 'object') {
    return [];
  }

  const overrides = findLastEntry(root.entries, 'overrides')?.value;
  const items = overrides?.kind === 'array' ? overrides.items : [];

  return [
    ...collectRuleSettings(root.entries, false),
    ...items.flatMap((item) =>
      item.kind === 'object'
        ? collectRuleSettings(item.entries, isToolsRepo && isStdHelperFiles(item.entries))
        : [],
    ),
  ];
}

function collectRuleSettings(
  entries: readonly JSONCEntry[],
  isHelperOverride: boolean,
): WeakSetting[] {
  const rules = findLastEntry(entries, 'rules')?.value;

  return rules?.kind === 'object'
    ? rules.entries.flatMap((rule) => collectWeakSettings(rule, isHelperOverride))
    : [];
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

  if (isHelperOverride && entry.key === helperRule && isBareOff(entry.value)) {
    return [];
  }

  return [{ rule: entry.key, severity, line: entry.line }];
}

// the severity is the value, or the first element of an array
function pickSeverity(value: JSONCNode): string | null {
  const first = value.kind === 'array' ? value.items[0] : value;

  return first?.kind === 'literal' ? first.text : null;
}

// the lint rule accepts the string alone, and no array that holds it
function isBareOff(value: JSONCNode): boolean {
  return value.kind === 'literal' && value.text === 'off';
}

function isStdHelperFiles(entries: readonly JSONCEntry[]): boolean {
  const files = findLastEntry(entries, 'files')?.value;

  return (
    files?.kind === 'array' &&
    files.items.length > 0 &&
    files.items.every((item) => item.kind === 'literal' && stdHelperPaths.includes(item.text))
  );
}

const optionFixes = new Map([
  ['zgeoff/no-abbreviated-names', 'add the key to the `allowedKeys` option of the rule'],
  ['zgeoff/file-named-for-export', 'add the file to the `loaderFiles` option of the rule'],
  [
    'zgeoff/no-domain-io',
    'add the name of a call that reaches nothing outside the module to the `allow` option of the rule',
  ],
  [
    'zgeoff/no-unported-call',
    'add a released file that can never change, such as a shipped migration, to the `ignore` option of the rule',
  ],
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
    ? "find the slow test's cause, then rewrite or split it to finish within its lane's limit; delete the setting"
    : 'fix the code and delete the setting: no override exempts this rule';
}
