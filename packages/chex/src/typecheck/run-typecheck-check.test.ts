import { expect, mock, onTestFinished, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readOptionalText } from '@zgeoff/std';
import { createStubBin } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { createGitCommit, readGitEnv, runGit } from '@zgeoff/testing/git';
import { runProgram } from '../program/run-program.ts';
import { runTypecheckCheck } from './run-typecheck-check.ts';

async function setupTest(script: string) {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('run-typecheck-check-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const env = readGitEnv(directory);
  const upstream = join(directory, 'upstream.git');
  const repo = join(directory, 'work');

  await runGit(directory, env, ['init', '--quiet', '--bare', '--initial-branch=main', upstream]);
  await runGit(directory, env, ['clone', '--quiet', upstream, repo]);
  await runGit(repo, env, ['switch', '--quiet', '--create', 'main']);

  await createGitCommit(repo, env, {
    '.gitignore': 'node_modules/\n',
    'package.json': JSON.stringify({ scripts: { typecheck: script } }),
    'turbo.json':
      '{\n  // every package reads it\n  "globalDependencies": ["tsconfig.base.json"],\n}\n',
    'libs/spout/src/pour.ts': 'export {};\n',
  });

  await runGit(repo, env, ['push', '--quiet', '-u', 'origin', 'main']);
  await runGit(repo, env, ['remote', 'set-head', 'origin', 'main']);
  await runGit(repo, env, ['switch', '--quiet', '--create', 'feature']);

  const runScript = mock<
    (argv: readonly string[], env: Readonly<Record<string, string | undefined>>) => Promise<number>
  >(() => Promise.resolve(0));

  const output: string[] = [];

  return {
    repo,
    env,
    runScript,
    output,
    writeTurbo: () => {
      const turboListing = JSON.stringify({
        packages: {
          count: 2,
          items: [
            { name: '@kettle/spout', path: 'libs/spout' },
            { name: '@kettle/lid', path: 'apps/lid' },
          ],
        },
      });

      createStubBin(join(repo, 'node_modules/.bin'), 'turbo', {
        script: `#!/bin/sh\necho '${turboListing}'\n`,
      });
    },
    createCommit: (files: Readonly<Record<string, string>>) => createGitCommit(repo, env, files),
    runCheck: (extraEnv: Readonly<Record<string, string>> = {}) =>
      runTypecheckCheck({
        cwd: repo,
        env: { ...env, ...extraEnv },
        runProgram,
        readText: readOptionalText,
        probeFile: existsSync,
        runScript,
        writeOutput: (text) => {
          output.push(text);
        },
      }),
  };
}

test('it runs the repo script with a turbo filter for each changed package, with node_modules/.bin on the PATH', async () => {
  const ctx = await setupTest('tsrs --noEmit && turbo run typecheck -- --checkers 2');

  ctx.writeTurbo();

  await ctx.createCommit({ 'libs/spout/src/pour.ts': 'export const cup = 1;\n' });

  const exitCode = await ctx.runCheck();

  const [call] = ctx.runScript.mock.calls;

  expect({
    exitCode,
    output: ctx.output,
    argv: call?.[0],
    path: call?.[1]['PATH']?.split(':')[0],
  }).toStrictEqual({
    exitCode: 0,
    output: ['typecheck: @kettle/spout and the packages that depend on them\n'],
    argv: [
      'sh',
      '-c',
      "tsrs --noEmit && turbo run typecheck '--filter=...@kettle/spout' -- --checkers 2",
    ],
    path: join(ctx.repo, 'node_modules/.bin'),
  });
});

test('it lets a ci-only script through on the narrowed run', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await ctx.createCommit({ 'libs/spout/src/pour.ts': 'export const cup = 1;\n' });
  await ctx.runCheck();

  expect(ctx.runScript.mock.calls[0]?.[1]['CHEX_ALLOW_CI_ONLY']).toBe('1');
});

test('it leaves the override unset on the whole run, so a ci-only script decides', async () => {
  const ctx = await setupTest('tsgo');

  await ctx.createCommit({ 'libs/spout/src/pour.ts': 'export const cup = 1;\n' });
  await ctx.runCheck();

  expect(ctx.runScript.mock.calls[0]?.[1]['CHEX_ALLOW_CI_ONLY']).toBeUndefined();
});

test('it passes the override of a hook job on to the whole run', async () => {
  const ctx = await setupTest('tsgo');

  await ctx.createCommit({ 'libs/spout/src/pour.ts': 'export const cup = 1;\n' });
  await ctx.runCheck({ CHEX_ALLOW_CI_ONLY: '1' });

  expect(ctx.runScript.mock.calls[0]?.[1]['CHEX_ALLOW_CI_ONLY']).toBe('1');
});

test("it returns the typecheck's exit code", async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();
  ctx.runScript.mockImplementation(() => Promise.resolve(2));

  await ctx.createCommit({ 'libs/spout/src/pour.ts': 'export const cup: string = 1;\n' });

  const exitCode = await ctx.runCheck();

  expect(exitCode).toBe(2);
});

test('it runs the whole typecheck when the branch changes a globalDependencies file', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await ctx.createCommit({ 'tsconfig.base.json': '{}\n' });
  await ctx.runCheck();

  expect({ output: ctx.output, argv: ctx.runScript.mock.calls[0]?.[0] }).toStrictEqual({
    output: [
      'typecheck: the whole repo, because the branch changes tsconfig.base.json, which the turbo config lists in globalDependencies\n',
    ],
    argv: ['bun', 'run', 'typecheck'],
  });
});

test('it runs the whole typecheck when the branch deletes a file outside every package', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await runGit(ctx.repo, ctx.env, ['rm', '--quiet', 'turbo.json']);
  await runGit(ctx.repo, ctx.env, ['commit', '--quiet', '-m', 'chore: drop turbo.json']);

  await ctx.runCheck();

  expect(ctx.output).toStrictEqual([
    'typecheck: the whole repo, because the branch changes turbo.json, which no workspace package holds\n',
  ]);
});

test('it runs the whole typecheck when the repo has no turbo', async () => {
  const ctx = await setupTest('tsc -b');

  await ctx.createCommit({ 'libs/spout/src/pour.ts': 'export const cup = 1;\n' });
  await ctx.runCheck();

  expect({ output: ctx.output, argv: ctx.runScript.mock.calls[0]?.[0] }).toStrictEqual({
    output: ['typecheck: the whole repo, because the typecheck script does not run turbo\n'],
    argv: ['bun', 'run', 'typecheck'],
  });
});

test('it skips a branch that changes no file a typecheck reads, and runs nothing', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await ctx.createCommit({ 'libs/spout/README.md': '# Spout\n' });

  const exitCode = await ctx.runCheck();

  expect({ exitCode, output: ctx.output, calls: ctx.runScript.mock.calls }).toStrictEqual({
    exitCode: 0,
    output: ['typecheck: skipped, because the branch changes no file that a typecheck reads\n'],
    calls: [],
  });
});

test('it runs the whole typecheck when the branch has no base to compare with', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await runGit(ctx.repo, ctx.env, ['remote', 'remove', 'origin']);

  await ctx.runCheck();

  expect({
    output: ctx.output[0]?.startsWith(
      "typecheck: the whole repo, because chex cannot read the branch's files: ",
    ),
    argv: ctx.runScript.mock.calls[0]?.[0],
  }).toStrictEqual({ output: true, argv: ['bun', 'run', 'typecheck'] });
});

test('it runs the whole typecheck when the repo has a pretypecheck script, which bun run would run first', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await ctx.createCommit({
    'package.json': JSON.stringify({
      scripts: { pretypecheck: 'bun run build', typecheck: 'turbo run typecheck' },
    }),
  });

  await ctx.runCheck();

  expect({ output: ctx.output, argv: ctx.runScript.mock.calls[0]?.[0] }).toStrictEqual({
    output: [
      'typecheck: the whole repo, because the repo has a pretypecheck or posttypecheck script\n',
    ],
    argv: ['bun', 'run', 'typecheck'],
  });
});

test('it reads globalDependencies from turbo.jsonc, even when the repo has no turbo to narrow with', async () => {
  const ctx = await setupTest('tsc -b');

  await runGit(ctx.repo, ctx.env, ['rm', '--quiet', 'turbo.json']);

  await ctx.createCommit({ 'turbo.jsonc': '{ "globalDependencies": ["schema.yaml"] }\n' });

  await runGit(ctx.repo, ctx.env, ['push', '--quiet', 'origin', 'HEAD:main']);

  await ctx.createCommit({ 'schema.yaml': 'kettle: true\n' });
  await ctx.runCheck();

  expect(ctx.output).toStrictEqual([
    'typecheck: the whole repo, because the typecheck script does not run turbo\n',
  ]);
});

test('it runs the whole typecheck when chex cannot read the turbo config, such as a folder named turbo.jsonc', async () => {
  const ctx = await setupTest('turbo run typecheck');

  ctx.writeTurbo();

  await runGit(ctx.repo, ctx.env, ['rm', '--quiet', 'turbo.json']);

  await ctx.createCommit({ 'libs/spout/README.md': '# Spout\n' });

  await mkdir(join(ctx.repo, 'turbo.jsonc'));

  const exitCode = await ctx.runCheck();

  expect({ exitCode, output: ctx.output, argv: ctx.runScript.mock.calls[0]?.[0] }).toStrictEqual({
    exitCode: 0,
    output: [
      "typecheck: the whole repo, because chex cannot read the turbo config's globalDependencies\n",
    ],
    argv: ['bun', 'run', 'typecheck'],
  });
});
