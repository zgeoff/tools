import { expect, test } from 'bun:test';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import type { FileTree } from './src/test-utils/create-lint-tree.ts';
import { runOxlintReports } from './src/test-utils/run-oxlint-reports.ts';

function setupTest() {
  return {
    lint: async (files: FileTree, args: readonly string[] = []) => {
      const directory = await createLintTree(files, {
        'zgeoff/no-rule-disable': 'error',
        'no-debugger': 'error',
      });

      return runOxlintReports(directory, ['-c', '.oxlintrc.json', ...args]);
    },
  };
}

test('it reports a disable of a locked rule in every comment form, and names the rule', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'next-line-disable-of-a-house-rule.ts':
      '// oxlint-disable-next-line zgeoff/no-class\nexport const value = 1;\n',
    'same-line-disable-of-a-house-rule.ts':
      'export const first = 1; // oxlint-disable-line zgeoff/no-class\nexport const value = 1;\n',
    'file-level-disable-of-a-house-rule.ts':
      '// oxlint-disable zgeoff/no-class\nexport const value = 1;\n',
    'block-comment-disable.ts': '/* oxlint-disable zgeoff/no-class */\nexport const value = 1;\n',
    'eslint-prefixed-disable.ts':
      '// eslint-disable-next-line zgeoff/no-class\nexport const value = 1;\n',
    'eslint-prefixed-same-line-disable.ts':
      'export const first = 1; // eslint-disable-line zgeoff/no-class\nexport const value = 1;\n',
    'oxlint-prefixed-block-same-line-disable.ts':
      'export const first = 1; /* oxlint-disable-line zgeoff/no-class */\nexport const value = 1;\n',
    'eslint-prefixed-block-next-line-disable.ts':
      '/* eslint-disable-next-line zgeoff/no-class */\nexport const value = 1;\n',
    'eslint-prefixed-file-level-disable.ts':
      '/* eslint-disable zgeoff/no-class */\nexport const value = 1;\n',
    'rule-name-that-a-reason-follows-with-no-space.ts':
      '// oxlint-disable-next-line typescript/ban-ts-comment--why\nexport const value = 1;\n',
    'rule-name-that-a-reason-follows-after-a-dash.ts':
      '// oxlint-disable-next-line zgeoff/no-class - why\nexport const value = 1;\n',
    'disable-that-lists-several-rules.ts':
      '// oxlint-disable-next-line no-console, zgeoff/no-class -- why\nexport const value = 1;\n',
    'disable-whose-rule-sits-on-the-next-line-of-a-block.ts':
      '/* oxlint-disable-next-line\n   zgeoff/no-class */\nexport const value = 1;\n',
    'file-level-disable-of-this-rule.ts':
      '// oxlint-disable zgeoff/no-rule-disable\nexport const value = 1;\n',
    'next-line-disable-of-this-rule.ts':
      '// oxlint-disable-next-line zgeoff/no-rule-disable\nexport const value = 1;\n',
    'type-assertion-disable-under-the-typescript-prefix.ts':
      '// oxlint-disable-next-line typescript/consistent-type-assertions\nexport const value = 1;\n',
    'type-assertion-disable-under-the-typescript-eslint-prefix.ts':
      '// eslint-disable-next-line @typescript-eslint/consistent-type-assertions\nexport const value = 1;\n',
    'type-assertion-disable-under-its-bare-name.ts':
      '// oxlint-disable-next-line consistent-type-assertions\nexport const value = 1;\n',
    'ban-ts-comment-disable-under-the-typescript-prefix.ts':
      '// oxlint-disable typescript/ban-ts-comment\nexport const value = 1;\n',
    'ban-ts-comment-disable-under-the-typescript-eslint-prefix.ts':
      '// eslint-disable @typescript-eslint/ban-ts-comment\nexport const value = 1;\n',
    'ban-ts-comment-disable-under-its-bare-name.ts':
      '// oxlint-disable ban-ts-comment\nexport const value = 1;\n',
    'disable-under-a-file-level-disable-of-this-rule.ts':
      '// oxlint-disable zgeoff/no-rule-disable\n// oxlint-disable-next-line zgeoff/no-class\nexport const value = 1;\n',
  });

  expect(reports).toStrictEqual({
    'next-line-disable-of-a-house-rule.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'same-line-disable-of-a-house-rule.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'file-level-disable-of-a-house-rule.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'block-comment-disable.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'eslint-prefixed-disable.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'eslint-prefixed-same-line-disable.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'oxlint-prefixed-block-same-line-disable.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'eslint-prefixed-block-next-line-disable.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'eslint-prefixed-file-level-disable.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'rule-name-that-a-reason-follows-with-no-space.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables typescript/ban-ts-comment inline',
      ),
    ],
    'rule-name-that-a-reason-follows-after-a-dash.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'disable-that-lists-several-rules.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'disable-whose-rule-sits-on-the-next-line-of-a-block.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline',
      ),
    ],
    'file-level-disable-of-this-rule.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-rule-disable inline',
      ),
    ],
    'next-line-disable-of-this-rule.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-rule-disable inline',
      ),
    ],
    'type-assertion-disable-under-the-typescript-prefix.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables typescript/consistent-type-assertions inline',
      ),
    ],
    'type-assertion-disable-under-the-typescript-eslint-prefix.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables @typescript-eslint/consistent-type-assertions inline',
      ),
    ],
    'type-assertion-disable-under-its-bare-name.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables consistent-type-assertions inline',
      ),
    ],
    'ban-ts-comment-disable-under-the-typescript-prefix.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables typescript/ban-ts-comment inline',
      ),
    ],
    'ban-ts-comment-disable-under-the-typescript-eslint-prefix.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables @typescript-eslint/ban-ts-comment inline',
      ),
    ],
    'ban-ts-comment-disable-under-its-bare-name.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables ban-ts-comment inline',
      ),
    ],
    'disable-under-a-file-level-disable-of-this-rule.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-rule-disable inline',
      ),
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 2 disables zgeoff/no-class inline',
      ),
    ],
  });
});

test('it reports a disable that names no rule, which turns every rule off', async () => {
  const ctx = setupTest();

  const bareReport =
    'error zgeoff(no-rule-disable): Line 1 holds a disable comment that names no rule, which turns every rule off, the house rules too. Remove it and fix the code. To exempt a case of one rule, use the config option of that rule.';

  const reports = await ctx.lint({
    'bare-file-level-disable.ts': '// oxlint-disable\nexport const value = 1;\n',
    'bare-next-line-disable.ts': '// oxlint-disable-next-line\nexport const value = 1;\n',
    'bare-eslint-disable.ts': '/* eslint-disable */\nexport const value = 1;\n',
    'bare-disable-with-a-reason.ts': '// oxlint-disable -- all of it\nexport const value = 1;\n',
    'bare-disable-with-a-dash-reason.ts':
      '// oxlint-disable - zgeoff/no-class is wrong here\nexport const value = 1;\n',
    'bare-block-disable-with-a-dash-reason.ts':
      '/* eslint-disable-line - all of it */\nexport const value = 1;\n',
  });

  expect(reports).toStrictEqual({
    'bare-file-level-disable.ts': [bareReport],
    'bare-next-line-disable.ts': [bareReport],
    'bare-eslint-disable.ts': [bareReport],
    'bare-disable-with-a-reason.ts': [bareReport],
    'bare-disable-with-a-dash-reason.ts': [bareReport],
    'bare-block-disable-with-a-dash-reason.ts': [bareReport],
  });
});

test('it passes a disable of another rule, an enable comment and a comment that mentions a rule', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint(
    {
      'disable-of-another-rule.ts':
        '// oxlint-disable-next-line no-debugger -- baseline\ndebugger;\n',
      'disable-of-another-rule-whose-dash-reason-names-a-house-rule.ts':
        '// oxlint-disable-next-line no-debugger - zgeoff/no-class is on elsewhere\ndebugger;\n',
      'ordinary-comment-that-mentions-a-rule.ts':
        '// zgeoff/no-class is on in this repo\nexport const value = 1;\n',
      'enable-comment.ts':
        '// oxlint-disable no-debugger\ndebugger;\n// oxlint-enable no-debugger\n',
      'rule-whose-name-only-ends-in-a-locked-name.ts':
        '// oxlint-disable-next-line acme/strict-ban-ts-comment\nexport const value = 1;\n',
    },
    ['--report-unused-disable-directives-severity', 'error'],
  );

  expect(reports).toStrictEqual({
    'disable-of-another-rule.ts': [],
    'disable-of-another-rule-whose-dash-reason-names-a-house-rule.ts': [],
    'ordinary-comment-that-mentions-a-rule.ts': [],
    'enable-comment.ts': [],
    'rule-whose-name-only-ends-in-a-locked-name.ts': [
      expect.stringContaining('error Unused oxlint-disable directive'),
    ],
  });
});

test('it points a disable at the option that exempts the case, or at a fix in the code', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'no-abbreviated-names.ts':
      '// oxlint-disable zgeoff/no-abbreviated-names\nexport const value = 1;\n',
    'file-named-for-export.ts':
      '// oxlint-disable zgeoff/file-named-for-export\nexport const value = 1;\n',
    'no-domain-io.ts': '// oxlint-disable zgeoff/no-domain-io\nexport const value = 1;\n',
    'no-unported-call.ts': '// oxlint-disable zgeoff/no-unported-call\nexport const value = 1;\n',
    'function-verb.ts': '// oxlint-disable zgeoff/function-verb\nexport const value = 1;\n',
    'verb-contract.ts': '// oxlint-disable zgeoff/verb-contract\nexport const value = 1;\n',
    'no-class.ts': '// oxlint-disable zgeoff/no-class\nexport const value = 1;\n',
    'no-jsdoc.ts': '// oxlint-disable zgeoff/no-jsdoc\nexport const value = 1;\n',
    'no-hidden-cast.ts': '// oxlint-disable zgeoff/no-hidden-cast\nexport const value = 1;\n',
    'max-test-timeout.ts': '// oxlint-disable zgeoff/max-test-timeout\nexport const value = 1;\n',
  });

  expect(reports).toStrictEqual({
    'no-abbreviated-names.ts': [
      expect.stringContaining('`allowedKeys` option of zgeoff/no-abbreviated-names'),
    ],
    'file-named-for-export.ts': [
      expect.stringContaining('`loaderFiles` option of zgeoff/file-named-for-export'),
    ],
    'no-domain-io.ts': [expect.stringContaining('`allow` option of zgeoff/no-domain-io')],
    'no-unported-call.ts': [expect.stringContaining('`ignore` option of zgeoff/no-unported-call')],
    'function-verb.ts': [expect.stringContaining('`exemptNames` option of zgeoff/function-verb')],
    'verb-contract.ts': [expect.stringContaining('`exemptNames` option of zgeoff/verb-contract')],
    'no-class.ts': [
      expect.stringContaining(
        'error zgeoff(no-rule-disable): Line 1 disables zgeoff/no-class inline, which this config refuses. Fix the code: no override or option exempts this rule.',
      ),
    ],
    'no-jsdoc.ts': [
      expect.stringContaining('Fix the code: no override or option exempts this rule.'),
    ],
    'no-hidden-cast.ts': [
      expect.stringContaining('Fix the code: no override or option exempts this rule.'),
    ],
    'max-test-timeout.ts': [
      expect.stringContaining('split it into tests that each finish within the limit'),
    ],
  });
});
