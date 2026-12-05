import { expect, mock, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { runProgram } from '../program/run-program.ts';
import type { CIOnlyCheck } from './pick-ci-only-verdict.ts';
import { runCIOnlyCheck } from './run-ci-only-check.ts';

async function setupTest() {
  const repo = await mkdtemp(join(tmpdir(), readRunFolderPrefix('run-ci-only-check-')));

  onTestFinished(() => rm(repo, { recursive: true, force: true }));

  const gitEnv = readGitEnv(repo);

  await runGit(repo, gitEnv, ['init', '--quiet']);
  await mkdir(join(repo, 'libs/spout'), { recursive: true });

  const runScript = mock<(argv: readonly string[]) => Promise<number>>(() => Promise.resolve(3));
  const errors: string[] = [];

  return {
    repo,
    runScript,
    errors,
    run: (
      check: CIOnlyCheck,
      command: readonly string[],
      env: Record<string, string | undefined>,
    ) =>
      runCIOnlyCheck({
        check,
        command,
        env: { ...gitEnv, ...env },
        runProgram,
        runScript,
        writeError: (text) => {
          errors.push(text);
        },
      }),
  };
}

test('it refuses a whole-repo typecheck, runs nothing and writes the message', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('typecheck', ['tsgo'], {
    npm_package_json: join(ctx.repo, 'package.json'),
    npm_lifecycle_script: 'chex ci-only typecheck -- tsgo',
  });

  expect({ exitCode, errors: ctx.errors.length, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 1,
    errors: 1,
    calls: [],
  });
});

test('it runs the command and returns its exit code in CI', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.run('typecheck', ['tsgo'], { CI: 'true' });

  expect({ exitCode, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 3,
    calls: [[['tsgo']]],
  });
});

test('it runs a typecheck that the caller filters to one package', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('typecheck', ['tsgo', '--filter', 'spout'], {
    npm_package_json: join(ctx.repo, 'package.json'),
    npm_lifecycle_script: 'chex ci-only typecheck -- tsgo',
  });

  expect(exitCode).toBe(3);
});

test('it runs a lint of named files', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('lint', ['oxlint', 'src/a.ts'], {
    npm_package_json: join(ctx.repo, 'package.json'),
    npm_lifecycle_script: 'chex ci-only lint -- oxlint',
  });

  expect(exitCode).toBe(3);
});

test('it runs a bare typecheck from the folder of a package inside the repo', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run('typecheck', ['tsgo'], {
    npm_package_json: join(ctx.repo, 'libs/spout/package.json'),
    npm_lifecycle_script: 'chex ci-only typecheck -- tsgo',
  });

  expect(exitCode).toBe(3);
});

test('it lets a gate with no command pass with the override and refuse without it', async () => {
  const ctx = await setupTest();
  const allowed = await ctx.run('lint', [], { CHEX_ALLOW_CI_ONLY: '1' });
  const refused = await ctx.run('lint', [], {});

  expect({ allowed, refused, calls: ctx.runScript.mock.calls }).toStrictEqual({
    allowed: 0,
    refused: 1,
    calls: [],
  });
});
