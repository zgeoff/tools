import { expect, mock, test } from 'bun:test';
import type { CommandOptions } from '../command/run-command.ts';
import { defineRig } from '../config/define-rig.ts';
import { testMemoryPreloadPath } from '../test-memory/constants.ts';
import { makeRecordingStub } from '../test-utils/make-recording-stub.ts';
import { runUnitTests } from './run-unit-tests.ts';

function setupTest() {
  const signal = new AbortController().signal;

  const runCommand = mock<(command: readonly string[], options: CommandOptions) => Promise<number>>(
    () => Promise.resolve(0),
  );

  const output = { out: makeRecordingStub(), err: makeRecordingStub() };

  return { signal, runCommand, output };
}

test('it exits 2, writes why and runs nothing for --watch when the tests need more than one run', async () => {
  const ctx = setupTest();

  const exitCode = await runUnitTests(
    defineRig({}),
    {
      workerCount: 1,
      flags: ['--watch'],
      tests: ['packages/oven/src/heat.test.ts', 'src/till.test.ts'],
      isDiscovery: false,
    },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve(['packages/oven/package.json', 'packages/oven/bunfig.toml']),
    },
  );

  expect({
    exitCode,
    errors: ctx.output.err.mock.calls,
    runCount: ctx.runCommand.mock.calls.length,
  }).toStrictEqual({
    exitCode: 2,
    errors: [
      [
        'rig: --watch needs the tests in one bun test run, and these tests need 2, one for each bunfig; name the tests of one bunfig\n',
      ],
    ],
    runCount: 0,
  });
});

test('it passes --watch on when the tests need one run', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({}),
    { workerCount: 1, flags: ['--watch'], tests: ['src/till.test.ts'], isDiscovery: false },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/till.test.ts']),
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0]).toContain('--watch');
});

test('it runs the unit command under diet in the repo and returns its exit code', async () => {
  const ctx = setupTest();

  ctx.runCommand.mockResolvedValue(4);

  const exitCode = await runUnitTests(
    defineRig({}),
    { workerCount: 2, flags: [], tests: ['src/a.test.ts'], isDiscovery: false },
    { repoRoot: '/repo', environment: { PATH: '/usr/bin' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
    },
  );

  expect(exitCode).toBe(4);

  expect(
    ctx.runCommand.mock.calls.map(([command, options]) => ({
      commandStart: command.slice(0, 6),
      lastArg: command.at(-1),
      options,
    })),
  ).toStrictEqual([
    {
      commandStart: ['bash', '/diet.sh', '--', 'bun', 'test', '--parallel=2'],
      lastArg: './src/a.test.ts',
      options: {
        cwd: '/repo',
        environment: {
          PATH: '/usr/bin',
          RIG_TEST_MEMORY_LIMIT_BYTES: '104857600',
          RIG_TEST_MEMORY_LANE: 'unit',
        },
        signal: ctx.signal,
      },
    },
  ]);
});

test('it gives diet the memory that the config declares for the unit lane', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({ lanes: { unit: { memory: '4G' } } }),
    { workerCount: 1, flags: [], tests: ['src/a.test.ts'], isDiscovery: true },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0].slice(0, 5)).toStrictEqual([
    'bash',
    '/diet.sh',
    '--budget',
    '4G',
    '--',
  ]);
});

test('it loads the test memory preload with the limit that the config declares for the unit lane', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({ lanes: { unit: { testMemory: '64M' } } }),
    { workerCount: 1, flags: ['--bail'], tests: ['src/a.test.ts'], isDiscovery: false },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
    },
  );

  expect(
    ctx.runCommand.mock.calls.map(([command, options]) => ({
      lastArgs: command.slice(-4),
      environment: options.environment,
    })),
  ).toStrictEqual([
    {
      lastArgs: ['--preload', testMemoryPreloadPath, '--bail', './src/a.test.ts'],
      environment: { RIG_TEST_MEMORY_LIMIT_BYTES: '67108864', RIG_TEST_MEMORY_LANE: 'unit' },
    },
  ]);
});

test('it leaves out the e2e folders that git tracks and runs a src/e2e folder that is no e2e folder', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({}),
    { workerCount: 1, flags: [], tests: ['src/e2e/codec.test.ts'], isDiscovery: true },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['e2e/login.test.ts', 'src/e2e/codec.test.ts']),
    },
  );

  const command = ctx.runCommand.mock.calls[0]?.[0] ?? [];

  expect(command).toContain('--path-ignore-patterns=e2e/**');
  expect(command).not.toContain('--path-ignore-patterns=src/e2e/**');
});

test('it runs the tests of a package with its own bunfig.toml from the package folder, after the root run', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({}),
    {
      workerCount: 1,
      flags: [],
      tests: ['packages/oven/src/heat.test.ts', 'src/till.test.ts'],
      isDiscovery: false,
    },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          'packages/oven/package.json',
          'packages/oven/bunfig.toml',
          'packages/oven/src/heat.test.ts',
          'src/till.test.ts',
        ]),
    },
  );

  expect(
    ctx.runCommand.mock.calls.map(([command, options]) => [options.cwd, command.at(-1)]),
  ).toStrictEqual([
    ['/repo', './src/till.test.ts'],
    ['/repo/packages/oven', './src/heat.test.ts'],
  ]);
});

test('it runs a test that a bunfigs entry matches from the repo root under that bunfig', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({
      bunfigs: [{ path: 'bunfig.window.toml', files: ['packages/shop/**/*.test.tsx'] }],
    }),
    {
      workerCount: 1,
      flags: [],
      tests: ['packages/shop/src/counter.test.tsx'],
      isDiscovery: false,
    },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve(['packages/shop/package.json', 'packages/shop/src/counter.test.tsx']),
    },
  );

  expect(
    ctx.runCommand.mock.calls.map(([command, options]) => ({ cwd: options.cwd, command })),
  ).toStrictEqual([
    {
      cwd: '/repo',
      command: expect.arrayContaining([
        '--config=./bunfig.window.toml',
        './packages/shop/src/counter.test.tsx',
      ]),
    },
  ]);
});

test('it runs every run after one fails and returns the first failing exit code, outside an agent host', async () => {
  const ctx = setupTest();

  ctx.runCommand.mockResolvedValueOnce(3).mockResolvedValueOnce(0);

  const exitCode = await runUnitTests(
    defineRig({}),
    {
      workerCount: 1,
      flags: [],
      tests: ['packages/oven/src/heat.test.ts', 'src/till.test.ts'],
      isDiscovery: false,
    },
    { repoRoot: '/repo', environment: { CI: 'true' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve(['packages/oven/package.json', 'packages/oven/bunfig.toml']),
    },
  );

  expect(exitCode).toBe(3);
  expect(ctx.runCommand).toHaveBeenCalledTimes(2);
});

test('it starts no further run after one run bails on an agent host', async () => {
  const ctx = setupTest();

  ctx.runCommand.mockResolvedValueOnce(3).mockResolvedValueOnce(0);

  const exitCode = await runUnitTests(
    defineRig({}),
    {
      workerCount: 1,
      flags: [],
      tests: ['packages/oven/src/heat.test.ts', 'src/till.test.ts'],
      isDiscovery: false,
    },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve(['packages/oven/package.json', 'packages/oven/bunfig.toml']),
    },
  );

  expect(exitCode).toBe(3);
  expect(ctx.runCommand).toHaveBeenCalledTimes(1);
});

test.each([['--bail'], ['--bail=2']])(
  "it starts no further run after one run fails with the caller's %p",
  async (bailFlag) => {
    const ctx = setupTest();

    ctx.runCommand.mockResolvedValueOnce(3).mockResolvedValueOnce(0);

    const exitCode = await runUnitTests(
      defineRig({}),
      {
        workerCount: 1,
        flags: [bailFlag],
        tests: ['packages/oven/src/heat.test.ts', 'src/till.test.ts'],
        isDiscovery: false,
      },
      { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
      {
        dietScript: '/diet.sh',
        runCommand: ctx.runCommand,
        output: ctx.output,
        probeWorkspaceRepo: () => Promise.resolve(true),
        readTrackedFiles: () =>
          Promise.resolve(['packages/oven/package.json', 'packages/oven/bunfig.toml']),
      },
    );

    expect(exitCode).toBe(3);
    expect(ctx.runCommand).toHaveBeenCalledTimes(1);
  },
);

test('it starts no further run once the run is aborted', async () => {
  const ctx = setupTest();

  const controller = new AbortController();

  ctx.runCommand.mockImplementation(() => {
    controller.abort();

    return Promise.resolve(1);
  });

  const exitCode = await runUnitTests(
    defineRig({}),
    {
      workerCount: 1,
      flags: [],
      tests: ['packages/oven/src/heat.test.ts', 'src/till.test.ts'],
      isDiscovery: false,
    },
    { repoRoot: '/repo', environment: {}, signal: controller.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve(['packages/oven/package.json', 'packages/oven/bunfig.toml']),
    },
  );

  expect(exitCode).toBe(1);
  expect(ctx.runCommand).toHaveBeenCalledTimes(1);
});

test.each([
  [{}, true],
  [{ CI: 'true' }, false],
  [{ RIG_ALLOW_WIDE_RUN: '1' }, false],
])('it adds --bail given the environment %p: %p', async (environment, hasBail) => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({}),
    { workerCount: 1, flags: [], tests: ['src/a.test.ts'], isDiscovery: false },
    { repoRoot: '/repo', environment, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0].includes('--bail')).toBe(hasBail);
});

test('it keeps the --bail=2 that the caller passes', async () => {
  const ctx = setupTest();

  await runUnitTests(
    defineRig({}),
    { workerCount: 1, flags: ['--bail=2'], tests: ['src/a.test.ts'], isDiscovery: false },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      runCommand: ctx.runCommand,
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0].filter((arg) => arg.startsWith('--bail'))).toStrictEqual(
    ['--bail=2'],
  );
});
