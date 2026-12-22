import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBashScript } from '@zgeoff/testing/bin';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';

async function setupTest() {
  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-build-if-missing-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const stubs = join(directory, 'stubs');
  const root = join(directory, 'repo');

  await mkdir(stubs);
  await mkdir(join(root, 'packages/ledger'), { recursive: true });

  await writeFile(
    join(stubs, 'bun'),

    // The stand-in build writes dist/, as a real build does.
    '#!/usr/bin/env bash\necho "bun $*" >> "$(dirname "$0")/calls.log"\nmkdir -p packages/ledger/dist\n',
    { mode: 0o755 },
  );

  await writeFile(join(stubs, 'calls.log'), '');

  const run = () =>
    runBashScript({
      script: fileURLToPath(new URL('build-if-missing.sh', import.meta.url)),
      args: ['packages/ledger', '@acme/ledger'],
      stubDirectory: stubs,
      tempDirectory: directory,
      commands: ['bash', 'dirname', 'mkdir', 'touch'],
      env: {},
      cwd: root,
    });

  const writeDist = async (file: string) => {
    await mkdir(join(root, 'packages/ledger/dist'), { recursive: true });
    await writeFile(join(root, 'packages/ledger/dist', file), '');
  };

  const markerExists = () => Bun.file(join(root, 'packages/ledger/dist/.build-complete')).exists();

  const readCalls = async () => {
    const log = await readFile(join(stubs, 'calls.log'), 'utf8');

    return log.split('\n').filter(Boolean);
  };

  return { run, writeDist, readCalls, markerExists };
}

test('it builds the package when it has no dist', async () => {
  const ctx = await setupTest();
  const result = await ctx.run();
  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, calls }).toStrictEqual({
    exitCode: 0,
    calls: ['bun run --filter @acme/ledger build'],
  });
});

test('it builds the package when a stopped build left declarations but no marker', async () => {
  const ctx = await setupTest();

  await ctx.writeDist('index.js');
  await ctx.writeDist('index.d.ts');

  const result = await ctx.run();
  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, calls }).toStrictEqual({
    exitCode: 0,
    calls: ['bun run --filter @acme/ledger build'],
  });
});

test('it skips the build when the package holds the build marker', async () => {
  const ctx = await setupTest();

  await ctx.writeDist('index.js');
  await ctx.writeDist('.build-complete');

  const result = await ctx.run();
  const calls = await ctx.readCalls();

  expect({ exitCode: result.exitCode, calls }).toStrictEqual({
    exitCode: 0,
    calls: [],
  });
});

test('it writes the build marker after a build', async () => {
  const ctx = await setupTest();

  await ctx.run();

  const markerExists = await ctx.markerExists();

  expect(markerExists).toBe(true);
});
