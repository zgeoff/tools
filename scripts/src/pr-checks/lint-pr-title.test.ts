import { expect, onTestFinished, test } from 'bun:test';
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBashScript } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { run } from '@zgeoff/testing/process';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, readRunFolderPrefix('.test-pr-checks-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');

  await mkdir(stubs);

  // The stand-in npm logs its call; the stand-in commitlint logs the title it reads and rejects or
  // accepts it as the test says.
  await writeFile(
    join(stubs, 'npm'),
    `#!/usr/bin/env bash
dir=$(dirname "$0")
echo "npm $*" >> "$dir/calls.log"
`,
  );

  await writeFile(join(stubs, 'calls.log'), '');
  await chmod(join(stubs, 'npm'), 0o755);

  // The stand-in commitlint rejects as the test says. In 'length' mode it also imitates the one
  // rule that matters here: it accepts a revert subject and rejects any other over 72 characters.
  // The real rules run in the tests that call installRealCommitlint.
  const installCommitlint = async (mode: 'accepts' | 'rejects' | 'length') => {
    const bin = join(directory, 'commitlint', 'node_modules', '.bin');

    await mkdir(bin, { recursive: true });

    const verdicts = {
      accepts: 'exit 0',
      rejects: 'echo "✖   subject may not be empty [subject-empty]"; exit 1',
      length: `case "$title" in
  Revert*) exit 0 ;;
esac
if (( \${#title} > 72 )); then
  echo "✖   header must not be longer than 72 characters, current length is \${#title} [header-max-length]"
  exit 1
fi`,
    };

    await writeFile(
      join(bin, 'commitlint'),
      `#!/usr/bin/env bash
title=$(cat)
echo "commitlint $title" >> "${join(stubs, 'calls.log')}"
${verdicts[mode]}
`,
    );

    await chmod(join(bin, 'commitlint'), 0o755);
  };

  // Links the repo's own commitlint and shared config in place of the install the stand-in npm
  // skips, so a test runs the real rules with no network.
  const installRealCommitlint = async () => {
    await mkdir(join(directory, 'commitlint'), { recursive: true });

    await symlink(
      fileURLToPath(new URL('../../../node_modules', import.meta.url)),
      join(directory, 'commitlint', 'node_modules'),
    );

    // A node that PATH finds can be a version manager's shim, which reads its config from HOME,
    // and the script gets the test's HOME. So the stand-in execs the program the shim picks.
    const node = await run(['node', '-p', 'process.execPath']);

    await writeFile(join(stubs, 'node'), `#!/bin/sh\nexec "${node.stdout.trim()}" "$@"\n`);
    await chmod(join(stubs, 'node'), 0o755);
  };

  const runScript = (script: string, env: Readonly<Record<string, string>>) =>
    runBashScript({
      script: fileURLToPath(new URL(script, import.meta.url)),
      args: [],
      stubDirectory: stubs,
      tempDirectory: directory,
      commands: ['bash', 'cat', 'dirname', 'mkdir'],
      env: {
        RUNNER_TEMP: directory,
        COMMITLINT_CLI: '@commitlint/cli@1.0.0',
        COMMITLINT_CONFIG: '@zgeoff/commitlint-config@1.0.0',
        CHEX: '@zgeoff/chex@9.9.9',
        REPO: 'acme/widgets',
        ...env,
      },
    });

  const readCalls = async () => {
    const log = await readFile(join(stubs, 'calls.log'), 'utf8');

    return log
      .split('\n')
      .filter(Boolean)
      .map((call) => call.replaceAll(directory, '<dir>'));
  };

  return { directory, installCommitlint, installRealCommitlint, run: runScript, readCalls };
}

test('it passes a title that commitlint accepts', async () => {
  const ctx = await setupTest();

  await ctx.installCommitlint('accepts');

  const result = await ctx.run('lint-pr-title.sh', {
    PR_TITLE: 'fix(api): retry a refused upload',
    PR_NUMBER: '2203',
    COMMITLINT_CLI: '@commitlint/cli@1.0.0',
    COMMITLINT_CONFIG: '@zgeoff/commitlint-config@1.0.0',
  });

  const calls = await ctx.readCalls();
  const config = await readFile(join(ctx.directory, 'commitlint', 'commitlint.config.mjs'), 'utf8');

  expect(result.exitCode).toBe(0);
  expect(config).toBe("export default { extends: ['@zgeoff/commitlint-config'] };\n");

  expect(calls).toStrictEqual([
    'npm install --no-save --ignore-scripts --no-audit --no-fund @commitlint/cli@1.0.0 @zgeoff/commitlint-config@1.0.0',
    'commitlint fix(api): retry a refused upload',
    'commitlint fix(api): retry a refused upload (#2203)',
  ]);
});

test('it prints the findings and the fix for a title that commitlint rejects', async () => {
  const ctx = await setupTest();

  await ctx.installCommitlint('rejects');

  const result = await ctx.run('lint-pr-title.sh', {
    PR_TITLE: 'Fixed the upload $(touch pwned)',
    PR_NUMBER: '2203',
    COMMITLINT_CLI: '@commitlint/cli@1.0.0',
    COMMITLINT_CONFIG: '@zgeoff/commitlint-config@1.0.0',
  });

  const calls = await ctx.readCalls();

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toContain('subject may not be empty [subject-empty]');

  expect(result.stderr).toContain(
    'Rename the PR title to a Conventional Commit in the imperative mood, such as "fix(api): retry a refused upload".',
  );

  expect(calls).toContain('commitlint Fixed the upload $(touch pwned)');
});

test.each([
  { title: `fix: ${'a'.repeat(59)}`, number: '2203', stderr: '' },
  {
    title: `fix: ${'a'.repeat(60)}`,
    number: '2203',
    stderr:
      'A squash merge adds " (#2203)" to the title, and the result fails the rules above. Keep the title to 64 characters or fewer.\n',
  },
  { title: `fix: ${'a'.repeat(61)}`, number: '12', stderr: '' },
  {
    title: `fix: ${'a'.repeat(62)}`,
    number: '12',
    stderr:
      'A squash merge adds " (#12)" to the title, and the result fails the rules above. Keep the title to 66 characters or fewer.\n',
  },
  {
    title: `fix: ${'a'.repeat(59)}`,
    number: '12345',
    stderr:
      'A squash merge adds " (#12345)" to the title, and the result fails the rules above. Keep the title to 63 characters or fewer.\n',
  },
  { title: `Revert "fix: ${'a'.repeat(55)}"`, number: '2203', stderr: '' },
  { title: `Revert "fix: ${'a'.repeat(60)}"`, number: '2203', stderr: '' },
])('it judges the title $title with the number $number through commitlint', async (row) => {
  const ctx = await setupTest();

  await ctx.installCommitlint('length');

  const result = await ctx.run('lint-pr-title.sh', {
    PR_TITLE: row.title,
    PR_NUMBER: row.number,
  });

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: row.stderr === '' ? 0 : 1,
    stderr: row.stderr,
  });
});

test('it prints no suffix advice for a plain title that commitlint rejects', async () => {
  const ctx = await setupTest();

  await ctx.installCommitlint('length');

  const result = await ctx.run('lint-pr-title.sh', {
    PR_TITLE: `fix: ${'a'.repeat(80)}`,
    PR_NUMBER: '2203',
  });

  expect(result.stderr).not.toContain('squash merge');
});

test.each([
  { case: 'missing', env: {} },
  { case: 'empty', env: { PR_NUMBER: '' } },
  { case: 'not digits', env: { PR_NUMBER: '12a' } },
])('it refuses a PR number that is $case, before it installs anything', async (row) => {
  const ctx = await setupTest();

  await ctx.installCommitlint('accepts');

  const result = await ctx.run('lint-pr-title.sh', {
    PR_TITLE: 'fix(api): retry a refused upload',
    ...row.env,
  });

  expect({
    exitCode: result.exitCode,
    stderr: result.stderr.startsWith("PR_NUMBER must be the pull request's number, all digits"),
    calls: await ctx.readCalls(),
  }).toStrictEqual({ exitCode: 1, stderr: true, calls: [] });
});

test.each([
  { case: 'a 64-character title', title: `fix: ${'a'.repeat(59)}`, stderr: '' },
  { case: 'a revert title of 69 characters', title: `Revert "fix: ${'a'.repeat(55)}"`, stderr: '' },
  { case: 'a revert title of 74 characters', title: `Revert "fix: ${'a'.repeat(60)}"`, stderr: '' },
  {
    case: 'a 65-character title',
    title: `fix: ${'a'.repeat(60)}`,
    stderr:
      'A squash merge adds " (#2203)" to the title, and the result fails the rules above. Keep the title to 64 characters or fewer.\n',
  },
  {
    case: 'a title of 30 emoji',
    title: `fix: ${'😀'.repeat(30)}`,
    stderr:
      'A squash merge adds " (#2203)" to the title, and the result fails the rules above. Keep the title to 64 characters or fewer.\n',
  },
])('it runs the real commitlint rules on $case', async (row) => {
  const ctx = await setupTest();

  await ctx.installRealCommitlint();

  const result = await ctx.run('lint-pr-title.sh', {
    PR_TITLE: row.title,
    PR_NUMBER: '2203',
  });

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: row.stderr === '' ? 0 : 1,
    stderr: row.stderr,
  });
});
