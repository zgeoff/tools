import { expect, mock, test } from 'bun:test';
import type { CommandOptions } from '../command/run-command.ts';
import { defineRig } from '../config/define-rig.ts';
import { makeRecordingStub } from '../test-utils/make-recording-stub.ts';
import { runCLI } from './run-cli.ts';

function setupTest() {
  const runCommand = mock<(command: readonly string[], options: CommandOptions) => Promise<number>>(
    () => Promise.resolve(0),
  );

  const output = { out: makeRecordingStub(), err: makeRecordingStub() };

  return {
    runCommand,
    output,
    run: {
      repoRoot: '/repo',
      environment: { CI: 'true' },
      signal: new AbortController().signal,
      runID: '4417',
    },
    deps: {
      dietScript: '/diet.sh',
      benchScript: '/run-bench-file.ts',
      output,
      initFiles: {
        readJSON: () => Promise.reject(new Error('no init here')),
        writeText: () => Promise.reject(new Error('no init here')),
        probeFile: () => Promise.reject(new Error('no init here')),
      },
      readWorkerCount: () => Promise.resolve({ kind: 'count' as const, count: 2 }),
      readImportEdges: () => Promise.reject(new Error('no related run here')),
      readBranchFiles: () => Promise.reject(new Error('no branch read here')),
      importModule: () => Promise.resolve({}),
      createWorkFolder: () => Promise.reject(new Error('no bench here')),
      readText: () => Promise.reject(new Error('no bench here')),
      probeFolder: () => Promise.reject(new Error('no bench here')),
      removeFolder: () => Promise.reject(new Error('no bench here')),
      readCommandOutput: () => Promise.reject(new Error('no bench here')),
      runCommand,
      wireBrowserLaneHooks: () => Promise.reject(new Error('no browser lane here')),
      readPeakResetWarning: () => null,
    },
  };
}

test('it runs the unit lane for rig unit, with the paths after it', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(['unit', './src/a.test.ts'], ctx.run, {
    ...ctx.deps,
    sources: { cwd: '/repo', probeFile: () => true },
    readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
    probeWorkspaceRepo: () => Promise.resolve(false),
    readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
  });

  expect(exitCode).toBe(0);

  expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers([
    '--randomize',
    '--path-ignore-patterns=**/*.kiln.test.ts',
    './src/a.test.ts',
  ]);
});

test('it passes a flag after rig unit on to bun test', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(['unit', '--seed=1'], ctx.run, {
    ...ctx.deps,
    sources: { cwd: '/repo', probeFile: () => true },
    readConfig: () => Promise.resolve(defineRig({})),
    probeWorkspaceRepo: () => Promise.resolve(false),
    readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
  });

  expect(exitCode).toBe(0);
  expect(ctx.runCommand.mock.calls[0]?.[0]).toContain('--seed=1');
});

test.each([
  ['unit', '--timeout=90000', ['--timeout=90000']],
  ['kiln', '--timeout=90000', ['--bail', '--timeout=90000']],
  ['browser', '--timeout', ['--timeout', '90000']],
])(
  'it exits 2 and runs nothing for rig %s given %s, because the lane limit lives in the config',
  async (command, timeoutArg, extraArgs) => {
    const ctx = setupTest();

    const exitCode = await runCLI([command, ...extraArgs], ctx.run, {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: () => true },
      readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve(['src/a.test.ts', 'src/a.kiln.test.ts', 'src/a.browser.test.ts']),
    });

    expect(exitCode).toBe(2);

    expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
      `rig: rig ${command} refuses ${timeoutArg}, because the lane limit lives in rig.config.ts\n`,
    );

    expect(ctx.runCommand).not.toHaveBeenCalled();
  },
);

test.each([
  ['unit', ['--isolate']],
  ['kiln', ['--bail', '--isolate=true']],
  ['browser', ['--isolate']],
])(
  'it exits 2 and runs nothing for rig %s given %p, because every lane shares one global per process',
  async (command, extraArgs) => {
    const ctx = setupTest();

    const exitCode = await runCLI([command, ...extraArgs], ctx.run, {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: () => true },
      readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve(['src/a.test.ts', 'src/a.kiln.test.ts', 'src/a.browser.test.ts']),
    });

    expect(exitCode).toBe(2);

    expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
      `rig: rig ${command} refuses --isolate, because every lane runs its files in one global per process\n`,
    );

    expect(ctx.runCommand).not.toHaveBeenCalled();
  },
);

test.each([
  ['unit', ['--concurrent']],
  ['kiln', ['--bail', '--concurrent=true']],
  ['browser', ['--concurrent']],
])(
  'it exits 2 and runs nothing for rig %s given %p, because per-test memory readings need one test at a time',
  async (command, extraArgs) => {
    const ctx = setupTest();

    const exitCode = await runCLI([command, ...extraArgs], ctx.run, {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: () => true },
      readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve(['src/a.test.ts', 'src/a.kiln.test.ts', 'src/a.browser.test.ts']),
    });

    expect({
      exitCode,
      errors: ctx.output.err.mock.calls,
      commands: ctx.runCommand.mock.calls,
    }).toStrictEqual({
      exitCode: 2,
      errors: [
        [
          `rig: rig ${command} refuses --concurrent, because per-test memory readings need tests to run one at a time\n`,
        ],
      ],
      commands: [],
    });
  },
);

test('it warns once that the memory check is off and still runs the tests when clear_refs refuses the write', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(
    ['unit'],
    { ...ctx.run, environment: { CI: 'true' } },
    {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: () => true },
      readConfig: () => Promise.resolve(defineRig({})),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
      readPeakResetWarning: () => 'rig: the per-test memory check is off for this run\n',
    },
  );

  expect({
    exitCode,
    errors: ctx.output.err.mock.calls,
    commandCount: ctx.runCommand.mock.calls.length,
  }).toStrictEqual({
    exitCode: 0,
    errors: [['rig: the per-test memory check is off for this run\n']],
    commandCount: 1,
  });
});

test('it runs a lane that the config declares for rig <lane>', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(['kiln'], ctx.run, {
    ...ctx.deps,
    sources: { cwd: '/repo', probeFile: () => true },
    readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
    probeWorkspaceRepo: () => Promise.resolve(false),
    readTrackedFiles: () => Promise.resolve(['src/a.kiln.test.ts']),
  });

  expect(exitCode).toBe(0);

  expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers([
    '--timeout=15000',
    '.kiln.test.ts',
  ]);
});

test('it runs the related tests for rig related', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(['related', 'src/a.ts'], ctx.run, {
    ...ctx.deps,
    sources: { cwd: '/repo', probeFile: () => true },
    readConfig: () => Promise.resolve(defineRig({})),
    probeWorkspaceRepo: () => Promise.resolve(false),
    readTrackedFiles: () => Promise.resolve([]),
  });

  expect(exitCode).toBe(0);
  expect(ctx.runCommand.mock.calls[0]?.[0]).toContain('./src/a.test.ts');
});

test('it exits 2 and names the commands for a command it does not know', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(['kilm'], ctx.run, {
    ...ctx.deps,
    sources: { cwd: '/repo', probeFile: () => true },
    readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
    probeWorkspaceRepo: () => Promise.resolve(false),
    readTrackedFiles: () => Promise.resolve([]),
  });

  expect(exitCode).toBe(2);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig: unknown command "kilm"; use one of bench, eval, init, related, unit, e2e, browser, docker, host, agent-sdk, model-api, kiln\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it exits 2 with the parser message for a command line it refuses', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI([], ctx.run, {
    ...ctx.deps,
    sources: { cwd: '/repo', probeFile: () => true },
    readConfig: () => Promise.resolve(defineRig({})),
    probeWorkspaceRepo: () => Promise.resolve(false),
    readTrackedFiles: () => Promise.resolve([]),
  });

  expect(exitCode).toBe(2);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    "rig: Positional argument 'command' is required\n",
  );
});

test.each([
  [['unit']],
  [['unit', 'modules/oven']],
  [['unit', 'oven']],
  [['unit', 'src/a.test.ts', 'modules/oven']],
  [['kiln', '--bail']],
])('it exits 2 with the reason and runs nothing for rig %p outside CI', async (argv) => {
  const ctx = setupTest();

  const exitCode = await runCLI(
    argv,
    { ...ctx.run, environment: {} },
    {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: (path) => path === '/repo/src/a.test.ts' },
      readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts', 'modules/oven/b.test.ts']),
    },
  );

  expect(exitCode).toBe(2);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    [
      `You may be running in a small sandbox. A run over a folder, a lane or the whole suite is slow there and can time out tests your change didn't break, so rig refused \`rig ${argv.join(' ')}\`.`,
      "Instead, run `bun run test:related` for the tests your change reaches, or name the test files you're working on, after you `git add` a new one. Run the tests of a file that match a name with `-t <name>` beside the file.",
      'CI runs the full suite on every push.',
      'If you mean to run it here, set RIG_ALLOW_WIDE_RUN=1.',
      '',
    ].join('\n'),
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test.each([
  [{}, ['unit', './src/a.test.ts', '--seed=1']],
  [{ RIG_ALLOW_WIDE_RUN: '1' }, ['unit']],
  [{ CI: 'true' }, ['kiln']],
])('it runs the tests outside CI given %p and %p', async (environment, argv) => {
  const ctx = setupTest();

  const exitCode = await runCLI(
    argv,
    { ...ctx.run, environment },
    {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: (path) => path === '/repo/src/a.test.ts' },
      readConfig: () => Promise.resolve(defineRig({ lanes: { kiln: { limit: '15s' } } })),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts', 'src/a.kiln.test.ts']),
    },
  );

  expect(exitCode).toBe(0);
  expect(ctx.runCommand).toHaveBeenCalled();
});

test.each([
  [['unit', '-t', 'boils', 'src/a.test.ts'], '-t=boils'],
  [['unit', 'src/a.test.ts', '--test-name-pattern', 'boils'], '--test-name-pattern=boils'],
])(
  'it runs the tests of the file that match the name for rig %p outside CI',
  async (argv, patternArg) => {
    const ctx = setupTest();

    const exitCode = await runCLI(
      argv,
      { ...ctx.run, environment: {} },
      {
        ...ctx.deps,
        sources: { cwd: '/repo', probeFile: (path) => path === '/repo/src/a.test.ts' },
        readConfig: () => Promise.resolve(defineRig({})),
        probeWorkspaceRepo: () => Promise.resolve(false),
        readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
      },
    );

    expect(exitCode).toBe(0);
    expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers([patternArg, './src/a.test.ts']);
  },
);

test('it runs the named file with a --retry count outside CI', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(
    ['unit', 'src/a.test.ts', '--retry', '1'],
    { ...ctx.run, environment: {} },
    {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: (path) => path === '/repo/src/a.test.ts' },
      readConfig: () => Promise.resolve(defineRig({})),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
    },
  );

  expect(exitCode).toBe(0);
  expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers(['--retry=1', './src/a.test.ts']);
});

test('it runs the related tests outside CI', async () => {
  const ctx = setupTest();

  const exitCode = await runCLI(
    ['related', 'src/a.ts'],
    { ...ctx.run, environment: {} },
    {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: () => true },
      readConfig: () => Promise.resolve(defineRig({})),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
    },
  );

  expect(exitCode).toBe(0);
  expect(ctx.runCommand.mock.calls[0]?.[0]).toContain('./src/a.test.ts');
});

test('it sets RIG_TEST_RUN on the bun test it starts', async () => {
  const ctx = setupTest();

  await runCLI(
    ['unit'],
    { ...ctx.run, environment: { CI: 'true', PATH: '/usr/bin' } },
    {
      ...ctx.deps,
      sources: { cwd: '/repo', probeFile: () => true },
      readConfig: () => Promise.resolve(defineRig({})),
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['src/a.test.ts']),
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[1].environment).toStrictEqual({
    CI: 'true',
    PATH: '/usr/bin',
    RIG_TEST_RUN: '1',
    RIG_TEST_MEMORY_LIMIT_BYTES: '104857600',
    RIG_TEST_MEMORY_LANE: 'unit',
  });
});
