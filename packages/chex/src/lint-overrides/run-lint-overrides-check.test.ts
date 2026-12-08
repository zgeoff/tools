import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { runProgram } from '../program/run-program.ts';
import { runLintOverridesCheck } from './run-lint-overrides-check.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('run-lint-overrides-check-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = {
    PATH: process.env['PATH'],
    HOME: directory,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test Author',
    GIT_AUTHOR_EMAIL: 'author@example.com',
    GIT_COMMITTER_NAME: 'Test Author',
    GIT_COMMITTER_EMAIL: 'author@example.com',
  };

  await $`git init --quiet`.cwd(directory).env(env);

  return {
    directory,
    env,
    async commitFiles(files: Readonly<Record<string, string>>) {
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(join(directory, path)), { recursive: true });
        await writeFile(join(directory, path), text);
      }

      await $`git add --all`.cwd(directory).env(env);
      await $`git commit --quiet -m ${'chore: add the scenario'}`.cwd(directory).env(env);
    },
    async commitLink(path: string, target: string) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await symlink(target, join(directory, path));

      await $`git add --all`.cwd(directory).env(env);
      await $`git commit --quiet -m ${'chore: link the config'}`.cwd(directory).env(env);
    },
    buildHelperOverride: (
      files = '["packages/std/src/types/to-tagged.ts"]',
      rule = 'typescript/consistent-type-assertions',
      severity = '"off"',
    ) =>
      `{\n  "overrides": [\n    {\n      "files": ${files},\n      "rules": { "${rule}": ${severity} }\n    }\n  ]\n}\n`,
    runCheck: () => runLintOverridesCheck({ cwd: directory, env, runProgram }),
    runCheckRecordingShows: () => {
      const shows: string[] = [];

      const findings = runLintOverridesCheck({
        cwd: directory,
        env,
        runProgram: (command, programOptions) => {
          if (command[1] === 'show') {
            shows.push(String(command[2]));
          }

          return runProgram(command, programOptions);
        },
      });

      return { findings, shows };
    },
  };
}

test('it passes a repo whose configs keep every house rule on', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': '{ "rules": { "zgeoff/no-class": "error", "no-debugger": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test.each([
  ['off', '"off"'],
  ['warn', '"warn"'],
  ['allow', '"allow"'],
  ['0', '0'],
  ['1', '1'],
  ['the first element of an array', '["off", { "files": 1 }]'],
])('it reports a zgeoff rule set to %s', async (_, setting) => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': `{\n  "rules": {\n    "zgeoff/no-class": ${setting}\n  }\n}\n`,
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message:
        'line 3 sets zgeoff/no-class to ' +
        `${setting.startsWith('[') ? 'off' : setting.replaceAll('"', '')}; fix the code and delete the setting: no override exempts this rule`,
    },
  ]);
});

test.each([
  'typescript/consistent-type-assertions',
  '@typescript-eslint/consistent-type-assertions',
  'consistent-type-assertions',
  'typescript/ban-ts-comment',
  'ban-ts-comment',
])('it reports %s turned off in an override, whatever the file', async (rule) => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'packages/kettle/.oxlintrc.json': `{\n  "overrides": [\n    {\n      "files": ["*.ts"],\n      // a comment\n      "rules": { "${rule}": "off", },\n    },\n  ],\n}\n`,
  });

  const findings = ctx.runCheck();

  expect(findings.map((finding) => finding.message)).toStrictEqual([
    `line 6 sets ${rule} to off; fix the types with a type guard, an annotation, \`satisfies\`, a schema parse or a \`@zgeoff/std\` helper, and set no override`,
  ]);
});

test('it reports a rule that a second config file turns down, and names the option of a rule that has one', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.casts.json': '{ "rules": { "zgeoff/function-verb": "warn" } }\n',
    '.oxlintrc.json': '{ "rules": { "zgeoff/max-test-timeout": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.casts.json',
      message:
        'line 1 sets zgeoff/function-verb to warn; fix the code, or add the name to the `exemptNames` option of the rule; delete the setting',
    },
    {
      path: '.oxlintrc.json',
      message:
        "line 1 sets zgeoff/max-test-timeout to off; find the slow test's cause, then rewrite or split it to finish within its lane's limit; delete the setting",
    },
  ]);
});

test('it names the allow option when a config turns zgeoff/no-domain-io off', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ '.oxlintrc.json': '{ "rules": { "zgeoff/no-domain-io": "off" } }\n' });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message:
        'line 1 sets zgeoff/no-domain-io to off; fix the code, or add the name of a call that reaches nothing outside the module to the `allow` option of the rule; delete the setting',
    },
  ]);
});

test('it names the ignore option when a config turns zgeoff/no-unported-call off', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': '{ "rules": { "zgeoff/no-unported-call": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message:
        'line 1 sets zgeoff/no-unported-call to off; fix the code, or add a released file that can never change, such as a shipped migration, to the `ignore` option of the rule; delete the setting',
    },
  ]);
});

test('it leaves alone a rule whose name only ends in a house rule name, and an error with options', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json':
      '{ "rules": { "acme/no-class": "off", "zgeoff/function-verb": ["error", { "exemptNames": ["off"] }] } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it accepts the assertion switch-off for the std helper files in the tools repo', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{"name":"tools"}',
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.json': ctx.buildHelperOverride(),
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it reports the std helper switch-off in a repo that is not tools', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{"name":"kettle"}',
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.json': ctx.buildHelperOverride(),
  });

  const findings = ctx.runCheck();

  expect(findings.map((finding) => finding.message)).toStrictEqual([
    expect.stringContaining('line 5 sets typescript/consistent-type-assertions to off'),
  ]);
});

test.each([
  [
    'a file outside the helpers',
    '["packages/std/src/types/to-tagged.ts", "packages/std/src/index.ts"]',
  ],
  ['a glob', '["packages/std/src/**"]'],
  ['no files', '[]'],
])('it reports the std helper switch-off in the tools repo for %s', async (_, files) => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{"name":"tools"}',
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.json': ctx.buildHelperOverride(files),
  });

  const findings = ctx.runCheck();

  expect(findings).toHaveLength(1);
});

test('it reports another rule that a std helper override of the tools repo sets', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{"name":"tools"}',
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.json': ctx.buildHelperOverride(undefined, 'zgeoff/no-hidden-cast'),
  });

  const findings = ctx.runCheck();

  expect(findings).toHaveLength(1);
});

test('it reports the helper rule at a warning in the tools repo', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{"name":"tools"}',
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.json': ctx.buildHelperOverride(undefined, undefined, '"warn"'),
  });

  const findings = ctx.runCheck();

  expect(findings).toHaveLength(1);
});

test('it reads a config file that holds more than one dotted suffix', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.ci.strict.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings.map((finding) => finding.path)).toStrictEqual(['.oxlintrc.ci.strict.json']);
});

test('it leaves alone a rules key that sits below the settings of a config', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json':
      '{ "settings": { "custom": { "rules": { "zgeoff/no-class": "off" } } }, "overrides": [{ "files": ["*.ts"], "settings": { "rules": { "zgeoff/no-class": "off" } } }] }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it reports the helper rule set to off in an array, for the std helper files of the tools repo', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{"name":"tools"}',
    'packages/std/package.json': '{"name":"@zgeoff/std"}',
    '.oxlintrc.json': ctx.buildHelperOverride(undefined, undefined, '["off"]'),
  });

  const findings = ctx.runCheck();

  expect(findings).toHaveLength(1);
});

test('it reads the files as HEAD holds them, not the working tree', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ '.oxlintrc.json': '{ "rules": { "zgeoff/no-class": "error" } }\n' });

  await writeFile(
    join(ctx.directory, '.oxlintrc.json'),
    '{ "rules": { "zgeoff/no-class": "off" } }\n',
  );

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it reports a setting in the file that a linked config points at', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'config/lint.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('app/.oxlintrc.json', '../config/lint.json');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'app/.oxlintrc.json',
      message: expect.stringContaining('sets zgeoff/no-class to off'),
    },
  ]);
});

test('it reports a linked config once when its target is a config too', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ '.oxlintrc.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('app/.oxlintrc.json', '../.oxlintrc.json');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: '.oxlintrc.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test.each([
  ['a path outside the repo', '../outside/lint.json'],
  ['a path that HEAD does not hold', 'missing/lint.json'],
])('it reports a linked config whose target is %s', async (_, target) => {
  const ctx = await setupTest();

  await ctx.commitLink('.oxlintrc.json', target);

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test('it reports a linked config whose target is an absolute path', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'lint.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('.oxlintrc.json', join(ctx.directory, 'lint.json'));

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test('it reports links that loop', async () => {
  const ctx = await setupTest();

  await ctx.commitLink('.oxlintrc.json', 'loop.json');
  await ctx.commitLink('loop.json', '.oxlintrc.json');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test('it reports a setting at the end of a chain of links', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'real.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('middle.json', 'real.json');
  await ctx.commitLink('app/.oxlintrc.json', '../middle.json');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'app/.oxlintrc.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it reports a setting in a file that a linked folder holds', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'real/lint.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('shared', 'real');
  await ctx.commitLink('app/.oxlintrc.json', '../shared/lint.json');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'app/.oxlintrc.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it reports a file once, under the first config path, when several links lead to it', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'config/lint.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('b/.oxlintrc.json', '../config/lint.json');
  await ctx.commitLink('a/.oxlintrc.json', '../config/lint.json');

  const findings = ctx.runCheck();

  expect(findings.map((finding) => finding.path)).toStrictEqual(['a/.oxlintrc.json']);
});

test('it reads a file once when several links lead to it', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'config/lint.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });
  await ctx.commitLink('b/.oxlintrc.json', '../config/lint.json');
  await ctx.commitLink('a/.oxlintrc.json', '../config/lint.json');

  const result = ctx.runCheckRecordingShows();

  expect(result.shows.filter((show) => show === 'HEAD:config/lint.json')).toHaveLength(1);
});

test('it reports a file under the first path in sorted order across every config that reaches it', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'a.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
    'm/.oxlintrc.json': '{ "extends": ["../a.json"] }\n',
  });

  await ctx.commitLink('z/.oxlintrc.json', '../a.json');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'a.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it reads a folder that a link in the middle of an extends path leaves with two dots', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'real/deep/keep.json': '{}\n',
    'real/rules.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
    '.oxlintrc.json': '{ "extends": ["./hop/../rules.json"] }\n',
  });

  await ctx.commitLink('hop', 'real/deep');

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'rules.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test.each([
  ['a file that is no folder', 'regular/../rules.json'],
  ['a trailing slash', 'rules.json/'],
])('it reports a link that reaches a file through %s', async (_, target) => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    regular: 'text\n',
    'rules.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  await ctx.commitLink('.oxlintrc.json', target);

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test('it reports a setting in a file that a config extends by a relative path', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'app/.oxlintrc.json': '{ "extends": ["./base/shared.json"] }\n',
    'app/base/shared.json': '{ "extends": ["../more.json"] }\n',
    'app/more.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'app/more.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it leaves alone a package config that a config extends, and checks files that extend each other once', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': '{ "extends": ["@zgeoff/oxlint-config/oxlintrc.json", "./other.json"] }\n',
    'other.json': '{ "extends": ["./.oxlintrc.json"], "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'other.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it leaves alone a package config that a config extends through a path into node_modules', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': '{ "extends": ["./node_modules/@zgeoff/oxlint-config/oxlintrc.json"] }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it reports a setting in a tracked file that an extends entry names like a package', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': '{ "extends": ["@fixture/settings/rules.json"] }\n',
    '@fixture/settings/rules.json': '{ "rules": { "typescript/ban-ts-comment": "warn" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '@fixture/settings/rules.json',
      message: expect.stringContaining('sets typescript/ban-ts-comment to warn'),
    },
  ]);
});

test.each([
  ['extends', '{ "extends": ["./safe.json"], "extends": ["./weak.json"] }'],
  ['rules', '{ "rules": { "zgeoff/no-class": "error" }, "rules": { "zgeoff/no-class": "off" } }'],
])('it reads the last of two %s keys, as oxlint does', async (_, config) => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    '.oxlintrc.json': `${config}\n`,
    'safe.json': '{}\n',
    'weak.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toHaveLength(1);
});

test('it reports a config that extends a file HEAD does not hold', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ '.oxlintrc.json': '{ "extends": ["./generated/lint.json"] }\n' });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'generated/lint.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test.each([
  ['-c', 'oxlint -c lint/strict.json src', 'lint/strict.json'],
  ['-c=', 'oxlint -c=lint/strict.json src', 'lint/strict.json'],
  ['--config', 'bunx oxlint --type-aware --config lint/strict.json', 'lint/strict.json'],
  ['-c attached to its value', 'oxlint -clint/strict.json src', 'lint/strict.json'],
  ['--config=', 'oxlint --config="lint/strict.json" .', 'lint/strict.json'],
  ['a quoted path with a space', 'oxlint -c "lint dir/strict.json" .', 'lint dir/strict.json'],
])('it reports a setting in a file that a script passes with %s', async (_, script, path) => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': JSON.stringify({ scripts: { lint: script } }),
    [path]: '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path, message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it resolves the config of a script against the folder that an earlier cd moved to', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': JSON.stringify({ scripts: { lint: 'cd nested && oxlint -c rules.json' } }),
    'nested/rules.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'nested/rules.json', message: expect.stringContaining('sets zgeoff/no-class to off') },
  ]);
});

test('it reads the scripts of a package.json that holds comments and a trailing comma', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': '{\n  // lint\n  "scripts": { "lint": "oxlint -c rules.json", },\n}\n',
    'rules.json': '{ "rules": { "zgeoff/no-class": "off" } }\n',
  });

  const findings = ctx.runCheck();

  expect(findings).toHaveLength(1);
});

test('it reports a package.json that it cannot parse', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ 'package.json': '{ "scripts": ' });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    { path: 'package.json', message: expect.stringContaining('chex cannot parse this file') },
  ]);
});

test('it leaves alone a config flag in a command that does not run oxlint', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': JSON.stringify({ scripts: { note: 'echo oxlint -c missing.json' } }),
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test('it resolves the config of a script against the folder of its package.json', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'packages/kettle/package.json': JSON.stringify({ scripts: { lint: 'oxlint -c ci.json' } }),
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: 'packages/kettle/ci.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test('it leaves alone a config flag of another program in a script', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': JSON.stringify({ scripts: { lint: 'oxlint . && tsc -c nothing.json' } }),
  });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([]);
});

test.each(['oxlint.config.ts', 'packages/kettle/oxlint.config.mts'])(
  'it reports the config in code at %s',
  async (path) => {
    const ctx = await setupTest();

    await ctx.commitFiles({ [path]: 'export default {};\n' });

    const findings = ctx.runCheck();

    expect(findings).toStrictEqual([
      { path, message: expect.stringContaining('write the config as a plain `.oxlintrc.json`') },
    ]);
  },
);

test.each([
  ['a truncated object', '{ "rules": { "zgeoff/no-class": "off" \n'],
  ['an undefined value', '{ "settings": { "x": undefined } }'],
  ['a missing comma', '{ "a": 1 "b": 2 }'],
])('it reports a config that is not JSON, with %s', async (_, text) => {
  const ctx = await setupTest();

  await ctx.commitFiles({ '.oxlintrc.json': text });

  const findings = ctx.runCheck();

  expect(findings).toStrictEqual([
    {
      path: '.oxlintrc.json',
      message: expect.stringContaining('commit the config as a plain `.oxlintrc.json`'),
    },
  ]);
});

test('it reports a config in code that a script passes with -c, and keeps the other findings', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({
    'package.json': JSON.stringify({
      scripts: { lint: 'oxlint -c rules.cjs -c oxlint.config.ts' },
    }),
    'rules.cjs': 'module.exports = {};\n',
    'oxlint.config.ts': 'export default {};\n',
  });

  const findings = ctx.runCheck();

  expect(findings.map((finding) => finding.path)).toStrictEqual(['oxlint.config.ts', 'rules.cjs']);
});

test('it exits 1 and prints each finding when run as a script', async () => {
  const ctx = await setupTest();

  await ctx.commitFiles({ '.oxlintrc.json': '{ "rules": { "zgeoff/no-class": "off" } }\n' });

  const result = await $`bun ${join(import.meta.dir, 'run-lint-overrides-check.ts')}`
    .cwd(ctx.directory)
    .env(ctx.env)
    .nothrow()
    .quiet();

  expect({ exitCode: result.exitCode, stdout: result.stdout.toString() }).toStrictEqual({
    exitCode: 1,
    stdout:
      '.oxlintrc.json: line 1 sets zgeoff/no-class to off; fix the code and delete the setting: no override exempts this rule\n',
  });
});
