import { expect, mock, test } from 'bun:test';
import invariant from 'tiny-invariant';
import type { BrowserLaneWiring } from '../browser/wire-browser-lane-hooks.ts';
import type { CommandOptions } from '../command/run-command.ts';
import { defineRig } from '../config/define-rig.ts';
import { testMemoryPreloadPath } from '../test-memory/constants.ts';
import { makeRecordingStub } from '../test-utils/make-recording-stub.ts';
import type { LaneHooks } from './lane-hooks.ts';
import { runLane } from './run-lane.ts';

function setupTest() {
  const signal = new AbortController().signal;

  const runCommand = mock<(command: readonly string[], options: CommandOptions) => Promise<number>>(
    () => Promise.resolve(0),
  );

  const browserHooks = {
    start: mock<LaneHooks['start']>(() => Promise.resolve({ kind: 'proceed', environment: {} })),
    run: mock<LaneHooks['run']>(() => Promise.resolve(0)),
    stop: mock<LaneHooks['stop']>(() => Promise.resolve()),
  };

  const wireBrowserLaneHooks = mock<(wiring: BrowserLaneWiring) => Promise<LaneHooks>>(() =>
    Promise.resolve(browserHooks),
  );

  const output = { out: makeRecordingStub(), err: makeRecordingStub() };
  const startKiln = mock<() => Promise<unknown>>();

  const e2eConfig = defineRig({
    programs: {
      'kettle-cli': {
        package: 'packages/kettle',
        source: 'src/cli.ts',
        build: 'bun build src/cli.ts --outfile dist/cli.js',
        artifact: 'dist/cli.js',
      },
    },
  });

  const e2eLane = e2eConfig.lanes.find((candidate) => candidate.name === 'e2e');

  invariant(e2eLane, 'the config holds no e2e lane');

  const kettleFiles = ['packages/kettle/package.json', 'packages/kettle/e2e/cli-boil.test.ts'];

  return {
    e2eRequest: { config: e2eConfig, lane: e2eLane, extraArgs: [] },
    kettleFiles,
    signal,
    runCommand,
    output,
    browserHooks,
    wireBrowserLaneHooks,
    startKiln,
    importModule: () => Promise.resolve({ default: startKiln }),
  };
}

test('it runs a repo lane under diet with its limit, its suffix filter and the start hook environment', async () => {
  const ctx = setupTest();

  const config = defineRig({
    lanes: { kiln: { limit: '15s', memory: '8G', start: 'test-utils/start-kiln.ts' } },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  if (lane === undefined) {
    throw new Error('the config holds no kiln lane');
  }

  ctx.startKiln.mockResolvedValue({ environment: { KILN_URL: 'http://localhost:7001' } });

  const exitCode = await runLane(
    { config, lane, extraArgs: ['--bail'] },
    { repoRoot: '/repo', environment: { PATH: '/usr/bin' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/fire.kiln.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(0);

  expect(ctx.runCommand).toHaveBeenCalledExactlyOnceWith(
    [
      'bash',
      '/diet.sh',
      '--budget',
      '8G',
      '--',
      'bun',
      'test',
      '--parallel=1',
      '--randomize',
      '--no-isolate',
      '--preload',
      testMemoryPreloadPath,
      '--timeout=15000',
      '.kiln.test.ts',
      '.kiln.test.tsx',
      '--bail',
    ],
    {
      cwd: '/repo',
      environment: {
        PATH: '/usr/bin',
        KILN_URL: 'http://localhost:7001',
        RIG_TEST_RUN: '1',
        RIG_TEST_MEMORY_LIMIT_BYTES: '1073741824',
        RIG_TEST_MEMORY_LANE: 'kiln',
      },
      signal: ctx.signal,
    },
  );
});

test('it runs the e2e lane on the e2e folders that git tracks', async () => {
  const ctx = setupTest();

  const config = defineRig({
    programs: {
      shell: { package: '.', source: 'src/cli.ts', build: 'true', artifact: 'dist/cli.js' },
      shop: { package: 'apps/shop', source: 'src/cli.ts', build: 'true', artifact: 'dist/cli.js' },
    },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'e2e');

  if (lane === undefined) {
    throw new Error('the config holds no e2e lane');
  }

  await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve([
          'e2e/login.test.ts',
          'apps/shop/package.json',
          'apps/shop/e2e/cart.test.ts',
        ]),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls.at(-1)?.[0]).toIncludeAllMembers([
    '--timeout=15000',
    './apps/shop/e2e/',
    './e2e/',
  ]);
});

test('it says so and exits 1 for the e2e lane of a repo with no e2e folder', async () => {
  const ctx = setupTest();
  const config = defineRig({});
  const lane = config.lanes.find((candidate) => candidate.name === 'e2e');

  if (lane === undefined) {
    throw new Error('the config holds no e2e lane');
  }

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(1);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: the e2e lane has no tests, so this run checked nothing: track a test file for it that rig.config.ts does not ignore, or remove its script and any entry for it in rig.config.ts\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it runs only the lane files that a path selects, in place of the suffix filter', async () => {
  const ctx = setupTest();
  const config = defineRig({ lanes: { kiln: { limit: '15s', memory: '8G' } } });
  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  if (lane === undefined) {
    throw new Error('the config holds no kiln lane');
  }

  await runLane(
    { config, lane, extraArgs: ['./pkg/src', '--seed=1'] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve(['pkg/src/fire.kiln.test.ts', 'pkg/src/fire.test.ts', 'pkg/src/fire.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0]).toStrictEqual([
    'bash',
    '/diet.sh',
    '--budget',
    '8G',
    '--',
    'bun',
    'test',
    '--parallel=1',
    '--randomize',
    '--no-isolate',
    '--preload',
    testMemoryPreloadPath,
    '--timeout=15000',
    '--bail',
    './pkg/src/fire.kiln.test.ts',
    '--seed=1',
  ]);
});

test.each([
  [{ CI: 'true' }, ['--timeout=15000', './pkg/src/fire.kiln.test.ts']],
  [{}, ['--timeout=15000', '--bail', './pkg/src/fire.kiln.test.ts']],
  [{ RIG_ALLOW_WIDE_RUN: '1' }, ['--timeout=15000', './pkg/src/fire.kiln.test.ts']],
])('it adds --bail only on an agent host, given the environment %p', async (environment, args) => {
  const ctx = setupTest();
  const config = defineRig({ lanes: { kiln: { limit: '15s' } } });
  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  invariant(lane, 'the config holds no kiln lane');

  await runLane(
    { config, lane, extraArgs: ['./pkg/src/fire.kiln.test.ts'] },
    { repoRoot: '/repo', environment, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/fire.kiln.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0].slice(-args.length)).toStrictEqual(args);
});

test('it keeps the --bail=3 that the caller passes', async () => {
  const ctx = setupTest();
  const config = defineRig({ lanes: { kiln: { limit: '15s' } } });
  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  invariant(lane, 'the config holds no kiln lane');

  await runLane(
    { config, lane, extraArgs: ['./pkg/src/fire.kiln.test.ts', '--bail=3'] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/fire.kiln.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0].slice(-3)).toStrictEqual([
    '--timeout=15000',
    './pkg/src/fire.kiln.test.ts',
    '--bail=3',
  ]);
});

test('it says so and exits 1 before the start hook for a suffix lane that git tracks no test file of', async () => {
  const ctx = setupTest();

  const config = defineRig({
    lanes: { kiln: { limit: '15s', start: 'test-utils/start-kiln.ts' } },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  if (lane === undefined) {
    throw new Error('the config holds no kiln lane');
  }

  const exitCode = await runLane(
    { config, lane, extraArgs: ['--seed=1'] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/fire.test.ts', 'pkg/src/fire.kiln.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(1);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: the kiln lane has no tests, so this run checked nothing: track a test file for it that rig.config.ts does not ignore, or remove its script and any entry for it in rig.config.ts\n',
  );

  expect(ctx.startKiln).not.toHaveBeenCalled();
  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it names the paths and exits 1 when they select none of the lane files', async () => {
  const ctx = setupTest();

  const config = defineRig({
    lanes: { kiln: { limit: '15s', start: 'test-utils/start-kiln.ts' } },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  if (lane === undefined) {
    throw new Error('the config holds no kiln lane');
  }

  const exitCode = await runLane(
    { config, lane, extraArgs: ['./pkg/src/fire.test.ts'] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve(['pkg/src/fire.kiln.test.ts', 'pkg/src/fire.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(1);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: the kiln lane has no tests that match ./pkg/src/fire.test.ts\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
  expect(ctx.startKiln).not.toHaveBeenCalled();
});

test('it runs the browser lane through its built-in hooks, with the lane memory and the run ID', async () => {
  const ctx = setupTest();
  const config = defineRig({});
  const lane = config.lanes.find((candidate) => candidate.name === 'browser');

  if (lane === undefined) {
    throw new Error('the config holds no browser lane');
  }

  ctx.browserHooks.run.mockResolvedValue(5);

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: { PATH: '/usr/bin' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/page.browser.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(5);

  expect(ctx.wireBrowserLaneHooks).toHaveBeenCalledExactlyOnceWith({
    repoRoot: '/repo',
    runID: '4417',
    memory: null,
    dietScript: '/diet.sh',
    environment: { PATH: '/usr/bin' },
    signal: ctx.signal,
  });

  expect(ctx.browserHooks.run).toHaveBeenCalledExactlyOnceWith(
    [
      '--preload',
      testMemoryPreloadPath,
      '--timeout=10000',
      '--bail',
      '.browser.test.ts',
      '.browser.test.tsx',
    ],
    { RIG_TEST_MEMORY_LIMIT_BYTES: '1073741824', RIG_TEST_MEMORY_LANE: 'browser' },
  );

  expect(ctx.browserHooks.stop).toHaveBeenCalledTimes(1);
  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it hands the start hook environment over to the lane test memory limit', async () => {
  const ctx = setupTest();

  const config = defineRig({
    lanes: { kiln: { limit: '15s', testMemory: '64M', start: 'test-utils/start-kiln.ts' } },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  invariant(lane, 'the config holds no kiln lane');

  ctx.startKiln.mockResolvedValue({
    environment: { RIG_TEST_MEMORY_LIMIT_BYTES: '1', RIG_TEST_MEMORY_LANE: 'other' },
  });

  await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/fire.kiln.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[1].environment).toStrictEqual({
    RIG_TEST_RUN: '1',
    RIG_TEST_MEMORY_LIMIT_BYTES: '67108864',
    RIG_TEST_MEMORY_LANE: 'kiln',
  });
});

test('it leaves the files of the other lanes out of the e2e run', async () => {
  const ctx = setupTest();

  const config = defineRig({
    lanes: { kiln: { limit: '15s' } },
    programs: {
      shell: { package: '.', source: 'src/cli.ts', build: 'true', artifact: 'dist/cli.js' },
    },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'e2e');

  if (lane === undefined) {
    throw new Error('the config holds no e2e lane');
  }

  await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['e2e/login.test.ts', 'e2e/live.model-api.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls.at(-1)?.[0]).toIncludeAllMembers([
    './e2e/',
    '--path-ignore-patterns=**/*.model-api.test.ts',
    '--path-ignore-patterns=**/*.kiln.test.ts',
  ]);
});

test('it exits 1 when a signal arrives while the stop hook cleans up after passing tests', async () => {
  const ctx = setupTest();

  const controller = new AbortController();

  const config = defineRig({});
  const lane = config.lanes.find((candidate) => candidate.name === 'browser');

  if (lane === undefined) {
    throw new Error('the config holds no browser lane');
  }

  ctx.browserHooks.stop.mockImplementation(() => {
    controller.abort();

    return Promise.resolve();
  });

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: controller.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['pkg/src/page.browser.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(1);
});

test('it builds each program once in its package folder and sets its artifact path for the tests', async () => {
  const ctx = setupTest();

  const exitCode = await runLane(
    ctx.e2eRequest,
    { repoRoot: '/repo', environment: { PATH: '/usr/bin' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () => Promise.resolve(ctx.kettleFiles),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(0);

  expect(ctx.runCommand.mock.calls[0]).toStrictEqual([
    ['bash', '-c', 'bun build src/cli.ts --outfile dist/cli.js'],
    { cwd: '/repo/packages/kettle', environment: { PATH: '/usr/bin' }, signal: ctx.signal },
  ]);

  expect(ctx.runCommand.mock.calls[1]?.[1]).toStrictEqual({
    cwd: '/repo',
    environment: {
      PATH: '/usr/bin',
      RIG_PROGRAM_KETTLE_CLI: '/repo/packages/kettle/dist/cli.js',
      RIG_TEST_MEMORY_LIMIT_BYTES: '1073741824',
      RIG_TEST_MEMORY_LANE: 'e2e',
    },
    signal: ctx.signal,
  });
});

test('it fails the lane with the program name when a build fails, and runs no test', async () => {
  const ctx = setupTest();

  ctx.runCommand.mockResolvedValueOnce(3);

  const exitCode = await runLane(
    ctx.e2eRequest,
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () => Promise.resolve(ctx.kettleFiles),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(3);
  expect(ctx.runCommand).toHaveBeenCalledTimes(1);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: the build of program "kettle-cli" failed with exit code 3: bun build src/cli.ts --outfile dist/cli.js\n',
  );
});

test('it exits 2 and runs nothing when an e2e folder sits in a package that no program names', async () => {
  const ctx = setupTest();

  const exitCode = await runLane(
    ctx.e2eRequest,
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          ...ctx.kettleFiles,
          'packages/teapot/package.json',
          'packages/teapot/e2e/cli-pour.test.ts',
        ]),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(2);
  expect(ctx.runCommand).not.toHaveBeenCalled();

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: packages/teapot/e2e has no program to run: declare the program in rig.config.ts programs, with the package it belongs to\n',
  );
});

test('it leaves the paths that the config ignores out of the e2e run, and needs no program for an ignored e2e folder', async () => {
  const ctx = setupTest();

  const config = defineRig({
    ignore: ['packages/teapot/**'],
    programs: {
      'kettle-cli': {
        package: 'packages/kettle',
        source: 'src/cli.ts',
        build: 'true',
        artifact: 'dist/cli.js',
      },
    },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'e2e');

  invariant(lane, 'the config holds no e2e lane');

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          ...ctx.kettleFiles,
          'packages/teapot/package.json',
          'packages/teapot/e2e/cli-pour.test.ts',
        ]),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  const testCommand = ctx.runCommand.mock.calls.at(-1)?.[0];

  invariant(testCommand, 'the lane ran no command');

  expect({
    exitCode,
    hasKettleFolder: testCommand.includes('./packages/kettle/e2e/'),
    hasTeapotFolder: testCommand.includes('./packages/teapot/e2e/'),
    hasIgnoreArg: testCommand.includes('--path-ignore-patterns=packages/teapot/**'),
  }).toStrictEqual({
    exitCode: 0,
    hasKettleFolder: true,
    hasTeapotFolder: false,
    hasIgnoreArg: true,
  });
});

test('it needs no program for an e2e folder whose test files the config all ignores, beside its other files', async () => {
  const ctx = setupTest();

  const config = defineRig({
    ignore: ['packages/teapot/e2e/**/*.test.ts'],
    programs: {
      'kettle-cli': {
        package: 'packages/kettle',
        source: 'src/cli.ts',
        build: 'true',
        artifact: 'dist/cli.js',
      },
    },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'e2e');

  invariant(lane, 'the config holds no e2e lane');

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          ...ctx.kettleFiles,
          'packages/teapot/package.json',
          'packages/teapot/e2e/README.md',
          'packages/teapot/e2e/cli-pour.test.ts',
        ]),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(0);
});

test('it needs no program for an e2e folder whose only unignored test belongs to a suffix lane', async () => {
  const ctx = setupTest();

  const config = defineRig({
    ignore: ['packages/teapot/e2e/cli-pour.test.ts'],
    programs: {
      'kettle-cli': {
        package: 'packages/kettle',
        source: 'src/cli.ts',
        build: 'true',
        artifact: 'dist/cli.js',
      },
    },
  });

  const lane = config.lanes.find((candidate) => candidate.name === 'e2e');

  invariant(lane, 'the config holds no e2e lane');

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          ...ctx.kettleFiles,
          'packages/teapot/package.json',
          'packages/teapot/e2e/cli-pour.test.ts',
          'packages/teapot/e2e/view.browser.test.ts',
        ]),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(0);
});

test('it leaves the paths that the config ignores out of a suffix lane run', async () => {
  const ctx = setupTest();
  const config = defineRig({ ignore: ['docs/drafts/**'], lanes: { kiln: { limit: '15s' } } });
  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  invariant(lane, 'the config holds no kiln lane');

  await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve(['pkg/src/fire.kiln.test.ts', 'docs/drafts/glaze.kiln.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(ctx.runCommand.mock.calls.at(-1)?.[0]).toIncludeAllMembers([
    '.kiln.test.ts',
    '--path-ignore-patterns=docs/drafts/**',
  ]);
});

test('it says so and exits 1 for a suffix lane when the config ignores every one of its test files', async () => {
  const ctx = setupTest();
  const config = defineRig({ ignore: ['docs/drafts/**'], lanes: { kiln: { limit: '15s' } } });
  const lane = config.lanes.find((candidate) => candidate.name === 'kiln');

  invariant(lane, 'the config holds no kiln lane');

  const exitCode = await runLane(
    { config, lane, extraArgs: [] },
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      output: ctx.output,
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['docs/drafts/glaze.kiln.test.ts']),
      importModule: ctx.importModule,
      runCommand: ctx.runCommand,
      wireBrowserLaneHooks: ctx.wireBrowserLaneHooks,
    },
  );

  expect(exitCode).toBe(1);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: the kiln lane has no tests, so this run checked nothing: track a test file for it that rig.config.ts does not ignore, or remove its script and any entry for it in rig.config.ts\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});
