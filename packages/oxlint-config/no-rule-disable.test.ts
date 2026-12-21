import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

test.each([
  [
    'a next-line disable of a house rule',
    '// oxlint-disable-next-line zgeoff/no-class\n',
    'zgeoff/no-class',
  ],
  [
    'a same-line disable of a house rule',
    'export const first = 1; // oxlint-disable-line zgeoff/no-class\n',
    'zgeoff/no-class',
  ],
  [
    'a file-level disable of a house rule',
    '// oxlint-disable zgeoff/no-class\n',
    'zgeoff/no-class',
  ],
  ['a block comment disable', '/* oxlint-disable zgeoff/no-class */\n', 'zgeoff/no-class'],
  [
    'an eslint-prefixed disable',
    '// eslint-disable-next-line zgeoff/no-class\n',
    'zgeoff/no-class',
  ],
  [
    'an eslint-prefixed same-line disable',
    'export const first = 1; // eslint-disable-line zgeoff/no-class\n',
    'zgeoff/no-class',
  ],
  [
    'an oxlint-prefixed block same-line disable',
    'export const first = 1; /* oxlint-disable-line zgeoff/no-class */\n',
    'zgeoff/no-class',
  ],
  [
    'an eslint-prefixed block next-line disable',
    '/* eslint-disable-next-line zgeoff/no-class */\n',
    'zgeoff/no-class',
  ],
  [
    'an eslint-prefixed file-level disable',
    '/* eslint-disable zgeoff/no-class */\n',
    'zgeoff/no-class',
  ],
  [
    'a rule name that a reason follows with no space',
    '// oxlint-disable-next-line typescript/ban-ts-comment--why\n',
    'typescript/ban-ts-comment',
  ],
  [
    'a rule name that a reason follows after a dash',
    '// oxlint-disable-next-line zgeoff/no-class - why\n',
    'zgeoff/no-class',
  ],
  [
    'a disable that lists several rules',
    '// oxlint-disable-next-line no-console, zgeoff/no-class -- why\n',
    'zgeoff/no-class',
  ],
  [
    'a disable whose rule sits on the next line of a block',
    '/* oxlint-disable-next-line\n   zgeoff/no-class */\n',
    'zgeoff/no-class',
  ],
  [
    'a file-level disable of this rule',
    '// oxlint-disable zgeoff/no-rule-disable\n',
    'zgeoff/no-rule-disable',
  ],
  [
    'a next-line disable of this rule',
    '// oxlint-disable-next-line zgeoff/no-rule-disable\n',
    'zgeoff/no-rule-disable',
  ],
  [
    'a type-assertion disable under the typescript prefix',
    '// oxlint-disable-next-line typescript/consistent-type-assertions\n',
    'typescript/consistent-type-assertions',
  ],
  [
    'a type-assertion disable under the typescript-eslint prefix',
    '// eslint-disable-next-line @typescript-eslint/consistent-type-assertions\n',
    '@typescript-eslint/consistent-type-assertions',
  ],
  [
    'a type-assertion disable under its bare name',
    '// oxlint-disable-next-line consistent-type-assertions\n',
    'consistent-type-assertions',
  ],
  [
    'a ban-ts-comment disable under the typescript prefix',
    '// oxlint-disable typescript/ban-ts-comment\n',
    'typescript/ban-ts-comment',
  ],
  [
    'a ban-ts-comment disable under the typescript-eslint prefix',
    '// eslint-disable @typescript-eslint/ban-ts-comment\n',
    '@typescript-eslint/ban-ts-comment',
  ],
  [
    'a ban-ts-comment disable under its bare name',
    '// oxlint-disable ban-ts-comment\n',
    'ban-ts-comment',
  ],
])('it reports %s', async (_, comment, rule) => {
  const result = await runOxlintTree(
    { 'sample.ts': `${comment}export const value = 1;\n` },
    'sample.ts',
    { 'zgeoff/no-rule-disable': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude(`disables ${rule} inline`);
});

test.each([
  ['a bare file-level disable', '// oxlint-disable\n'],
  ['a bare next-line disable', '// oxlint-disable-next-line\n'],
  ['a bare eslint disable', '/* eslint-disable */\n'],
  ['a bare disable with a reason', '// oxlint-disable -- all of it\n'],
  ['a bare disable with a dash reason', '// oxlint-disable - zgeoff/no-class is wrong here\n'],
  ['a bare block disable with a dash reason', '/* eslint-disable-line - all of it */\n'],
])('it reports %s, which turns every rule off', async (_, comment) => {
  const result = await runOxlintTree(
    { 'sample.ts': `${comment}export const value = 1;\n` },
    'sample.ts',
    { 'zgeoff/no-rule-disable': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('disable comment that names no rule');
  expect(result.stdout).not.toInclude('.oxlintrc.json');
});

test.each([
  ['a disable of another rule', '// oxlint-disable-next-line no-debugger -- baseline\ndebugger;\n'],
  [
    'a disable of another rule whose dash reason names a house rule',
    '// oxlint-disable-next-line no-debugger - zgeoff/no-class is on elsewhere\ndebugger;\n',
  ],
  [
    'an ordinary comment that mentions a rule',
    '// zgeoff/no-class is on in this repo\nexport const value = 1;\n',
  ],
  ['an enable comment', '// oxlint-disable no-debugger\ndebugger;\n// oxlint-enable no-debugger\n'],
])('it passes %s', async (_, source) => {
  const result = await runOxlintTree({ 'sample.ts': source }, 'sample.ts', {
    'zgeoff/no-rule-disable': 'error',
    'no-debugger': 'error',
  });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toInclude('no-rule-disable');
});

test('it passes a disable of a rule whose name only ends in a locked name', async () => {
  const source =
    '// oxlint-disable-next-line acme/strict-ban-ts-comment\nexport const value = 1;\n';

  const result = await runOxlintTree({ 'sample.ts': source }, 'sample.ts', {
    'zgeoff/no-rule-disable': 'error',
  });

  expect(result.stdout).toInclude('Unused oxlint-disable directive');
  expect(result.stdout).not.toInclude('no-rule-disable');
});

test.each([
  ['zgeoff/no-abbreviated-names', 'allowedKeys'],
  ['zgeoff/file-named-for-export', 'loaderFiles'],
  ['zgeoff/no-domain-io', 'allow'],
  ['zgeoff/no-unported-call', 'ignore'],
  ['zgeoff/function-verb', 'exemptNames'],
  ['zgeoff/verb-contract', 'exemptNames'],
])('it points a disable of %s at the %s option', async (rule, option) => {
  const result = await runLintTree(
    { 'sample.ts': `// oxlint-disable ${rule}\nexport const value = 1;\n` },
    'sample.ts',
    { 'zgeoff/no-rule-disable': 'error' },
  );

  expect(result.stdout).toInclude(`\`${option}\` option of ${rule}`);
});

test('it tells the agent to fix the code when a disabled rule has no option', async () => {
  const result = await runLintTree(
    { 'sample.ts': '// oxlint-disable zgeoff/no-class\nexport const value = 1;\n' },
    'sample.ts',
    { 'zgeoff/no-rule-disable': 'error' },
  );

  expect(result.stdout).toInclude('Fix the code: no override or option exempts this rule.');
  expect(result.stdout).not.toInclude('.oxlintrc.json');
});

test('it still reports a disable that sits under a file-level disable of the rule itself', async () => {
  const source =
    '// oxlint-disable zgeoff/no-rule-disable\n// oxlint-disable-next-line zgeoff/no-class\nexport const value = 1;\n';

  const result = await runLintTree({ 'sample.ts': source }, 'sample.ts', {
    'zgeoff/no-rule-disable': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('disables zgeoff/no-rule-disable inline');
  expect(result.stdout).toInclude('disables zgeoff/no-class inline');
});

test.each([
  ['zgeoff/no-jsdoc', 'Fix the code: no override or option exempts this rule.'],
  ['zgeoff/no-hidden-cast', 'Fix the code: no override or option exempts this rule.'],
  ['zgeoff/max-test-timeout', 'split it into tests that each finish within the limit'],
])('it points a disable of %s at a fix in the code', async (rule, fix) => {
  const result = await runLintTree(
    { 'sample.ts': `// oxlint-disable ${rule}\nexport const value = 1;\n` },
    'sample.ts',
    { 'zgeoff/no-rule-disable': 'error' },
  );

  expect(result.stdout).toInclude(fix);
});
