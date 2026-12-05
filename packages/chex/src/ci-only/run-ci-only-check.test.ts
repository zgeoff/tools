import { expect, mock, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import type { CIOnlyCheck } from './pick-ci-only-verdict.ts';
import { runCIOnlyCheck } from './run-ci-only-check.ts';

// A workspace one folder below the repo root, so no git folder marks its root.
async function setupTest() {
  const repo = await mkdtemp(join(tmpdir(), readRunFolderPrefix('run-ci-only-check-')));

  onTestFinished(() => rm(repo, { recursive: true, force: true }));

  const root = join(repo, 'kitchen');

  await writeTreeFiles(root, {
    'package.json': JSON.stringify({ name: 'kitchen', workspaces: ['libs/*'] }),
    'src/pour.ts': 'export {};\n',
    'lint config.json': '{}\n',
    'libs/spout/package.json': JSON.stringify({ name: 'spout' }),
    'libs/lid/package.json': JSON.stringify({ name: 'lid' }),
  });

  const runScript = mock<(argv: readonly string[], cwd: string | undefined) => Promise<number>>(
    () => Promise.resolve(3),
  );

  const errors: string[] = [];

  return {
    root,
    runScript,
    errors,
    run: (
      check: CIOnlyCheck,
      command: readonly string[],
      script: string,
      options: { env?: Record<string, string | undefined>; folder?: string } = {},
    ) =>
      runCIOnlyCheck({
        check,
        command,
        cwd: options.folder ?? root,
        env: { npm_lifecycle_script: script, ...options.env },
        runScript,
        writeError: (text) => {
          errors.push(text);
        },
      }),
  };
}

test.each([
  {
    title: 'a bare typecheck',
    check: 'typecheck',
    command: ['tsgo'],
    script: 'chex ci-only typecheck -- tsgo',
  },
  {
    title: 'a typecheck filtered with a glob that selects every package',
    check: 'typecheck',
    command: ['turbo', 'run', 'typecheck', '--filter', '*'],
    script: 'chex ci-only typecheck -- turbo run typecheck',
  },
  {
    title: 'a typecheck filtered to a name that is no package',
    check: 'typecheck',
    command: ['tsgo', '--filter', 'saucer'],
    script: 'chex ci-only typecheck -- tsgo',
  },
  {
    title: 'a bare lint',
    check: 'lint',
    command: ['oxlint'],
    script: 'chex ci-only lint -- oxlint',
  },
  {
    title: 'a bare lint of a script that names its config in quotes',
    check: 'lint',
    command: ['oxlint', '--config', 'lint config.json'],
    script: 'chex ci-only lint -- oxlint --config "lint config.json"',
  },
  {
    title: 'a lint that gives a config file as the value of a flag',
    check: 'lint',
    command: ['oxlint', '--config', 'lint config.json'],
    script: 'chex ci-only lint -- oxlint',
  },
  {
    title: 'a lint of the repo root',
    check: 'lint',
    command: ['oxlint', '.'],
    script: 'chex ci-only lint -- oxlint',
  },
  {
    title: 'a lint of the repo root by its full path',
    check: 'lint',
    command: ['oxlint', 'ROOT'],
    script: 'chex ci-only lint -- oxlint',
  },
  {
    title: 'a lint of a file that does not exist',
    check: 'lint',
    command: ['oxlint', 'src/missing.ts'],
    script: 'chex ci-only lint -- oxlint',
  },
  {
    title: 'a lint of a folder above the repo',
    check: 'lint',
    command: ['oxlint', 'src/pour.ts', '..'],
    script: 'chex ci-only lint -- oxlint',
  },
] as const)('it refuses $title, runs nothing and writes the message', async (row) => {
  const ctx = await setupTest();

  const exitCode = await ctx.run(
    row.check,
    row.command.map((word) => (word === 'ROOT' ? ctx.root : word)),
    row.script,
  );

  expect({ exitCode, errors: ctx.errors.length, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 1,
    errors: 1,
    calls: [],
  });
});

test.each([
  { title: 'CI is set', env: { CI: 'true' } },
  { title: 'the override is set', env: { CHEX_ALLOW_CI_ONLY: '1' } },
])('it runs the command and returns its exit code when $title', async (row) => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('typecheck', ['tsgo'], 'chex ci-only typecheck -- tsgo', {
    env: row.env,
  });

  expect({ exitCode, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 3,
    calls: [[['tsgo'], undefined]],
  });
});

test('it runs the command in CI when the script folder does not exist', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('lint', ['oxlint'], 'chex ci-only lint -- oxlint', {
    env: { CI: 'true' },
    folder: join(ctx.root, 'gone'),
  });

  expect(exitCode).toBe(3);
});

test('it runs a program that checks its own folder in the folder of the package a filter names', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run(
    'typecheck',
    ['tsgo', '--noEmit', '--filter', 'spout'],
    'chex ci-only typecheck -- tsgo --noEmit',
  );

  expect({ exitCode, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 3,
    calls: [[['tsgo', '--noEmit'], join(ctx.root, 'libs/spout')]],
  });
});

test.each([
  { title: 'CI is set', env: { CI: 'true' } },
  { title: 'the override is set', env: { CHEX_ALLOW_CI_ONLY: '1' } },
])('it withholds the filter from a program that knows none when $title', async (row) => {
  const ctx = await setupTest();

  const exitCode = await ctx.run(
    'typecheck',
    ['tsgo', '--noEmit', '--filter', 'spout', '--filter', 'saucer'],
    'chex ci-only typecheck -- tsgo --noEmit',
    { env: row.env },
  );

  expect({ exitCode, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 3,
    calls: [[['tsgo', '--noEmit'], undefined]],
  });
});

test('it passes a package filter on to a program that knows it', async () => {
  const ctx = await setupTest();

  await ctx.run(
    'typecheck',
    ['turbo', 'run', 'typecheck', '--filter', 'lid'],
    'chex ci-only typecheck -- turbo run typecheck',
  );

  expect(ctx.runScript.mock.calls).toStrictEqual([
    [['turbo', 'run', 'typecheck', '--filter', 'lid'], undefined],
  ]);
});

test('it stops at the first filtered package whose check fails', async () => {
  const ctx = await setupTest();

  await ctx.run(
    'typecheck',
    ['tsgo', '--filter', 'spout', '--filter', 'lid'],
    'chex ci-only typecheck -- tsgo',
  );

  expect(ctx.runScript.mock.calls).toHaveLength(1);
});

test.each([
  { title: 'a file', args: ['src/pour.ts'] },
  { title: 'a folder', args: ['src'] },
  { title: 'a file after a flag without a value', args: ['--fix', 'src/pour.ts'] },
])('it runs a lint of $title', async (row) => {
  const ctx = await setupTest();
  const exitCode = await ctx.run('lint', ['oxlint', ...row.args], 'chex ci-only lint -- oxlint');

  expect({ exitCode, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 3,
    calls: [[['oxlint', ...row.args], undefined]],
  });
});

test('it runs a bare typecheck from the folder of a workspace package', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('typecheck', ['tsgo'], 'chex ci-only typecheck -- tsgo', {
    folder: join(ctx.root, 'libs/spout'),
  });

  expect(exitCode).toBe(3);
});

test.each([
  {
    title: 'a typecheck whose arguments reach chex',
    check: 'typecheck',
    command: ['tsgo'],
    script: 'chex ci-only typecheck -- tsgo',
    expected: 'bun run typecheck --filter <package>',
  },
  {
    title: 'a typecheck in a chained script',
    check: 'typecheck',
    command: ['tsgo', '--filter', 'spout'],
    script: 'w=$(count) && chex ci-only typecheck -- tsgo && turbo run typecheck',
    expected: "running `bun run typecheck` in that package's folder",
  },
  {
    title: 'a lint in a chained script',
    check: 'lint',
    command: ['oxlint'],
    script: 'w=$(count) && chex ci-only lint -- oxlint && turbo run lint',
    expected: '`bun x oxlint <file>...`',
  },
] as const)('it suggests only a form that works for $title', async (row) => {
  const ctx = await setupTest();

  await ctx.run(row.check, row.command, row.script);

  expect(ctx.errors.join('')).toContain(row.expected);
});
