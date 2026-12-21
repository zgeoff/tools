import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

test('it reports a repo config that sets a comment rule', async () => {
  const rules = { 'zgeoff/no-comment-rule-override': 'error', 'zgeoff/no-jsdoc': 'off' };
  const files = { '.git': 'gitdir: elsewhere\n', 'sample.ts': 'export const value = 1;\n' };

  const result = await runLintTree(files, 'sample.ts', rules);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('.oxlintrc.json sets zgeoff/no-jsdoc');
});

test('it reports a comment rule set in a second repo config', async () => {
  const extra = '{\n  "rules": {\n    "zgeoff/max-consecutive-line-comments": "off"\n  }\n}\n';

  const files = {
    '.git': 'gitdir: elsewhere\n',
    '.oxlintrc.imports.json': extra,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(1);

  expect(result.stdout).toInclude(
    '.oxlintrc.imports.json sets zgeoff/max-consecutive-line-comments',
  );
});

test.each([
  ['typescript/consistent-type-assertions'],
  ['@typescript-eslint/consistent-type-assertions'],
  ['consistent-type-assertions'],
  ['zgeoff/no-hidden-cast'],
  ['zgeoff/no-rule-disable'],
  ['typescript/ban-ts-comment'],
  ['@typescript-eslint/ban-ts-comment'],
  ['ban-ts-comment'],
])('it reports a repo config that sets the locked rule %s', async (rule) => {
  const extra = `{\n  "overrides": [{ "files": ["*.ts"], "rules": { "${rule}": "off" } }]\n}\n`;

  const files = {
    '.git': 'gitdir: elsewhere\n',
    '.oxlintrc.casts.json': extra,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude(`.oxlintrc.casts.json sets ${rule}`);
});

test.each([
  {
    title: 'the tools repo',
    repoName: 'tools',
    helperFiles: ['packages/std/src/types/to-tagged.ts'],
    rule: 'typescript/consistent-type-assertions',
    expectedExitCode: 0,
  },
  {
    title: 'another repo',
    repoName: 'kettle',
    helperFiles: ['packages/std/src/types/to-tagged.ts'],
    rule: 'typescript/consistent-type-assertions',
    expectedExitCode: 1,
  },
  {
    title: 'the tools repo, for a file beside the helpers',
    repoName: 'tools',
    helperFiles: ['packages/std/src/types/to-tagged.ts', 'packages/std/src/index.ts'],
    rule: 'typescript/consistent-type-assertions',
    expectedExitCode: 1,
  },
  {
    title: 'the tools repo, for a glob',
    repoName: 'tools',
    helperFiles: ['packages/std/src/**'],
    rule: 'typescript/consistent-type-assertions',
    expectedExitCode: 1,
  },
  {
    title: 'the tools repo, for another locked rule',
    repoName: 'tools',
    helperFiles: ['packages/std/src/types/to-tagged.ts'],
    rule: 'zgeoff/no-hidden-cast',
    expectedExitCode: 1,
  },
])('it handles the std helper override of $title', async (row) => {
  const override = `{\n  "overrides": [{ "files": ${JSON.stringify(row.helperFiles)}, "rules": { "${row.rule}": "off" } }]\n}\n`;

  const files = {
    '.git': 'gitdir: elsewhere\n',
    'package.json': JSON.stringify({ name: row.repoName }),
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.helpers.json': override,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(row.expectedExitCode);
});

test.each([
  {
    title: 'a rules key below the settings of a config',
    file: '.oxlintrc.helpers.json',
    config: '{ "settings": { "custom": { "rules": { "zgeoff/no-hidden-cast": "off" } } } }\n',
    expectedExitCode: 0,
  },
  {
    title: 'a config file that holds more than one dotted suffix',
    file: '.oxlintrc.ci.strict.json',
    config: '{ "rules": { "zgeoff/no-hidden-cast": "off" } }\n',
    expectedExitCode: 1,
  },
  {
    title: 'the helper rule set to off in an array, for the std helper files',
    file: '.oxlintrc.helpers.json',
    config:
      '{ "overrides": [{ "files": ["packages/std/src/types/to-tagged.ts"], "rules": { "typescript/consistent-type-assertions": ["off"] } }] }\n',
    expectedExitCode: 1,
  },
])('it handles $title', async (row) => {
  const files = {
    '.git': 'gitdir: elsewhere\n',
    'package.json': JSON.stringify({ name: 'tools' }),
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    [row.file]: row.config,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(row.expectedExitCode);
});

test('it ignores a rule whose name only ends in a locked rule name', async () => {
  const extra = '{\n  "rules": { "acme/strict-no-hidden-cast": "off" }\n}\n';

  const files = {
    '.git': 'gitdir: elsewhere\n',
    '.oxlintrc.extra.json': extra,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it reports a locked rule whose config key holds an escape', async () => {
  const extra = '{\n  "rules": { "\\u0074ypescript/ban-ts-comment": "allow" }\n}\n';

  const files = {
    '.git': 'gitdir: elsewhere\n',
    '.oxlintrc.escaped.json': extra,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('.oxlintrc.escaped.json sets typescript/ban-ts-comment');
});

test('it reports a locked rule set in a config of a nested folder', async () => {
  const files = {
    '.git': 'gitdir: elsewhere\n',
    'packages/app/.oxlintrc.json': '{\n  "rules": { "zgeoff/no-jsdoc": "off", }\n}\n',
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('packages/app/.oxlintrc.json sets zgeoff/no-jsdoc');
});

test('it reports a locked rule in a config whose trailing comma is followed by a comment', async () => {
  const extra = '{\n  "rules": { "\\u0074ypescript/ban-ts-comment": "off", // no\n  }\n}\n';

  const files = {
    '.git': 'gitdir: elsewhere\n',
    '.oxlintrc.extra.json': extra,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('.oxlintrc.extra.json sets typescript/ban-ts-comment');
});

test('it ignores a comment rule named only inside a config comment', async () => {
  const extra = '{\n  // "zgeoff/no-jsdoc": "off",\n  "rules": {}\n}\n';

  const files = {
    '.git': 'gitdir: elsewhere\n',
    '.oxlintrc.extra.json': extra,
    'sample.ts': 'export const value = 1;\n',
  };

  const result = await runLintTree(files, 'sample.ts', {
    'zgeoff/no-comment-rule-override': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it reports an override once when a run lints several files', async () => {
  const rules = { 'zgeoff/no-comment-rule-override': 'error', 'zgeoff/no-jsdoc': 'off' };

  const files = {
    '.git': 'gitdir: elsewhere\n',
    'first.ts': 'export const first = 1;\n',
    'second.ts': 'export const second = 2;\n',
  };

  const result = await runOxlintTree(files, '.', rules);

  expect(result.exitCode).toBe(1);
  expect(result.stdout.split('sets zgeoff/no-jsdoc')).toHaveLength(2);
});
