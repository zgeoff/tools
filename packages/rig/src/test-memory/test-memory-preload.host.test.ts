import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { testMemoryPreloadPath } from './constants.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('rig-test-memory-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it fails the one test that grows its bun test process past twice the limit', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.directory, 'loaf.test.ts'),
    [
      "import { expect, test } from 'bun:test';",
      "test('loaf builds a 64 MiB buffer', () => {",
      '  const buffer = new Uint8Array(64 * 1024 * 1024).fill(1);',
      '  expect(buffer.length).toBe(67108864);',
      '});',
      "test('loaf builds nothing', () => {",
      '  expect(1).toBe(1);',
      '});',
      '',
    ].join('\n'),
  );

  const child = Bun.spawn(['bun', 'test', '--preload', testMemoryPreloadPath, './loaf.test.ts'], {
    cwd: ctx.directory,
    env: {
      PATH: process.env['PATH'],
      RIG_TEST_MEMORY_LIMIT_BYTES: String(16 * 1024 * 1024),
      RIG_TEST_MEMORY_LANE: 'unit',
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);

  expect({
    exitCode,
    failed: stderr.match(/^\(fail\) .*$/gmu)?.map((line) => line.replace(/ \[.*\]$/u, '')),
    passed: /^\s*\d+ pass$/mu.exec(stderr)?.[0].trim(),
    message: /^error: This test grew .*$/mu.exec(stderr)?.[0],
  }).toStrictEqual({
    exitCode: 1,
    failed: ['(fail) loaf builds a 64 MiB buffer'],
    passed: '1 pass',
    message: expect.stringMatching(
      /^error: This test grew its process by [\d.]+ MiB, above the 16 MiB test memory limit of the unit lane, and past 32 MiB, where rig fails it\./u,
    ),
  });
});

test.each([
  [
    'a GitHub Actions run, as an annotation',
    'true',
    /^::warning title=rig test memory::This test grew its process by [\d.]+ MiB, above the 16 MiB test memory limit of the unit lane\. rig fails a test that grows past 32 MiB\./mu,
  ],
  [
    'any other run, as a rig line',
    '',
    /^rig: This test grew its process by [\d.]+ MiB, above the 16 MiB test memory limit of the unit lane\. rig fails a test that grows past 32 MiB\./mu,
  ],
])(
  'it passes a test that grows between the limit and twice it, and warns of it in %s',
  async (_title, githubActions, warning) => {
    const ctx = await setupTest();

    await writeFile(
      join(ctx.directory, 'crumb.test.ts'),
      [
        "import { expect, test } from 'bun:test';",
        "test('crumb builds a 24 MiB buffer', () => {",
        '  const buffer = new Uint8Array(24 * 1024 * 1024).fill(1);',
        '  expect(buffer.length).toBe(25165824);',
        '});',
        '',
      ].join('\n'),
    );

    const child = Bun.spawn(
      ['bun', 'test', '--preload', testMemoryPreloadPath, './crumb.test.ts'],
      {
        cwd: ctx.directory,
        env: {
          PATH: process.env['PATH'],
          RIG_TEST_MEMORY_LIMIT_BYTES: String(16 * 1024 * 1024),
          RIG_TEST_MEMORY_LANE: 'unit',
          GITHUB_ACTIONS: githubActions,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );

    const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);

    expect({
      exitCode,
      passed: /^\s*\d+ pass$/mu.exec(stderr)?.[0].trim(),
      isWarned: warning.test(stderr),
    }).toStrictEqual({ exitCode: 0, passed: '1 pass', isWarned: true });
  },
);

test('it runs the onTestFinished cleanups of a test that grows past the limit', async () => {
  const ctx = await setupTest();

  const markerPath = join(ctx.directory, 'cleaned-up.txt');

  await writeFile(
    join(ctx.directory, 'cleanup.test.ts'),
    [
      "import { onTestFinished, test } from 'bun:test';",
      "import { writeFileSync } from 'node:fs';",
      "test('loaf cleans up after building a 64 MiB buffer', () => {",
      `  onTestFinished(() => writeFileSync(${JSON.stringify(markerPath)}, 'done'));`,
      '  new Uint8Array(64 * 1024 * 1024).fill(1);',
      '});',
      '',
    ].join('\n'),
  );

  const child = Bun.spawn(
    ['bun', 'test', '--preload', testMemoryPreloadPath, './cleanup.test.ts'],
    {
      cwd: ctx.directory,
      env: {
        PATH: process.env['PATH'],
        RIG_TEST_MEMORY_LIMIT_BYTES: String(16 * 1024 * 1024),
        RIG_TEST_MEMORY_LANE: 'unit',
      },
      stdout: 'ignore',
      stderr: 'pipe',
    },
  );

  onTestFinished(() => {
    child.kill();
  });

  const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  const marker = await readFile(markerPath, 'utf8').catch(() => null);

  expect({
    exitCode,
    failed: stderr.match(/^\(fail\) .*$/gmu)?.map((line) => line.replace(/ \[.*\]$/u, '')),
    marker,
    message: /^error: This test grew .*$/mu.exec(stderr)?.[0],
  }).toStrictEqual({
    exitCode: 1,
    failed: ['(fail) loaf cleans up after building a 64 MiB buffer'],
    marker: 'done',
    message: expect.stringMatching(
      /^error: This test grew its process by [\d.]+ MiB, above the 16 MiB test memory limit of the unit lane, and past 32 MiB, where rig fails it\./u,
    ),
  });
});
