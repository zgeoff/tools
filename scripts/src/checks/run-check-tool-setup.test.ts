import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { startStubServer } from '@zgeoff/testing/server';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { createScriptRun } from '../test-utils/create-script-run.ts';
import { runCheckToolSetup } from './run-check-tool-setup.ts';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-run-check-tool-setup-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const runnerTemp = join(directory, 'runner');

  await mkdir(runnerTemp);

  const server = startStubServer(() => new Response('fake tool\n'));

  const pin = {
    url: `${server.url}/tool`,
    sha256: new Bun.CryptoHasher('sha256').update('fake tool\n').digest('hex'),
    packaging: 'binary',
    neededBy: 'shell check',
  } as const;

  const printed: string[] = [];

  const run = (env: Record<string, string>) =>
    runCheckToolSetup({
      env: { ...process.env, ...env },
      pins: { shfmt: pin, actionlint: pin, gitleaks: pin },
      fileSystem: nodeFileSystem,
      runCommand,
      writeOutput: (text) => {
        printed.push(text);
      },
    });

  return { directory, runnerTemp, server, printed, run };
}

test('it installs shfmt, actionlint and gitleaks even for a job that asks for no tool', async () => {
  const ctx = await setupTest();

  const exitCode = await ctx.run({
    PART: 'test',
    RUNNER_TEMP: ctx.runnerTemp,
    GITHUB_PATH: join(ctx.directory, 'github-path'),
  });

  const installed = await Promise.all(
    ['shfmt', 'actionlint', 'gitleaks'].map((tool) =>
      readFile(join(ctx.runnerTemp, `${tool}-bin`, tool), 'utf8'),
    ),
  );

  expect({ exitCode, installed }).toStrictEqual({
    exitCode: 0,
    installed: ['fake tool\n', 'fake tool\n', 'fake tool\n'],
  });
});

test('it stops at the first tool whose install fails', async () => {
  const ctx = await setupTest();
  const exitCode = await ctx.run({ PART: 'all', RUNNER_TEMP: '', GITHUB_PATH: '' });

  expect({ exitCode, requests: ctx.server.requests, printed: ctx.printed }).toStrictEqual({
    exitCode: 1,
    requests: [],
    printed: ['::error::shfmt: the install needs RUNNER_TEMP and GITHUB_PATH\n'],
  });
});

test('it fails with an error when run as a script with no RUNNER_TEMP', async () => {
  const run = await createScriptRun(join(import.meta.dir, 'run-check-tool-setup.ts'));
  const result = await run.runScript({ PART: 'all' });

  expect({ exitCode: result.exitCode, stdout: result.stdout }).toStrictEqual({
    exitCode: 1,
    stdout: '::error::shfmt: the install needs RUNNER_TEMP and GITHUB_PATH\n',
  });
});
