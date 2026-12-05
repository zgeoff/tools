import { expect, mock, test } from 'bun:test';
import type { CommandOptions } from '../command/run-command.ts';
import { defineRig } from '../config/define-rig.ts';
import { makeRecordingStub } from '../test-utils/make-recording-stub.ts';
import type { RigRun } from '../types.ts';
import type { BranchFiles } from '../workspace/read-branch-files.ts';
import type { ImportEdge } from './read-import-edges.ts';
import type { WorkerCount } from './read-worker-count.ts';
import { runRelatedTests } from './run-related-tests.ts';

function setupTest() {
  const signal = new AbortController().signal;

  const runCommand = mock<(command: readonly string[], options: CommandOptions) => Promise<number>>(
    () => Promise.resolve(0),
  );

  const output = { out: makeRecordingStub(), err: makeRecordingStub() };
  const readWorkerCount = mock<() => Promise<WorkerCount>>();

  const readImportEdges = mock<
    (repoRoot: string, files: readonly string[]) => Promise<readonly ImportEdge[]>
  >(() => Promise.resolve([]));

  const readBranchFiles = mock<
    (folder: string, environment: RigRun['environment']) => Promise<BranchFiles>
  >(() => Promise.reject(new Error('the run names its paths')));

  return { signal, runCommand, readWorkerCount, readImportEdges, readBranchFiles, output };
}

test('it runs the unit lane on the related test and returns its exit code', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });
  ctx.runCommand.mockResolvedValue(1);

  const exitCode = await runRelatedTests(
    ['src/a.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: { PATH: '/usr/bin' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(1);
  expect(ctx.runCommand).toHaveBeenCalledTimes(1);

  expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers([
    '--parallel=2',
    './src/a.test.ts',
  ]);

  expect(ctx.runCommand.mock.calls[0]?.[0]).not.toContain('--timeout=15000');

  expect(ctx.runCommand.mock.calls[0]?.[1]).toStrictEqual({
    cwd: '/repo',
    environment: {
      PATH: '/usr/bin',
      RIG_TEST_MEMORY_LIMIT_BYTES: '104857600',
      RIG_TEST_MEMORY_LANE: 'unit',
    },
    signal: ctx.signal,
  });
});

test('it leaves every lane out of the run, as the unit run does', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  await runRelatedTests(
    ['src/a.ts'],
    defineRig({ lanes: { kiln: { limit: '9s' } } }),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers([
    '--path-ignore-patterns=**/*.kiln.test.ts',
    '--path-ignore-patterns=**/*.host.test.ts',
  ]);
});

test('it adds the slow-host timeout when the host gets 1 worker', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 1 });

  await runRelatedTests(
    ['src/a.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0]).toIncludeAllMembers([
    '--parallel=1',
    '--timeout=15000',
    './src/a.test.ts',
  ]);
});

test('it says so and exits 0 when no path has a related test', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  const exitCode = await runRelatedTests(
    ['src/a.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(0);

  expect(ctx.output.out).toHaveBeenCalledExactlyOnceWith(
    'rig related: runs no tests, because no unit test sits beside a changed file\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it runs no test for a changed file under a path that the config ignores', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  const exitCode = await runRelatedTests(
    ['skip/oven.ts'],
    defineRig({ ignore: ['skip/**'] }),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(0);

  expect(ctx.output.out).toHaveBeenCalledExactlyOnceWith(
    'rig related: runs no tests, because no unit test sits beside a changed file\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it runs 50 related test files, the default cap', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  const paths = Array.from({ length: 50 }, (_, index) => `src/t${index}.test.ts`);

  const exitCode = await runRelatedTests(
    paths,
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(0);

  expect(ctx.runCommand.mock.calls[0]?.[0].slice(-50)).toStrictEqual(
    paths.map((path) => `./${path}`),
  );
});

test('it runs the related tests of each package with its own bunfig.toml from that package', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  await runRelatedTests(
    ['packages/oven/src/heat.ts', 'packages/kettle/src/boil.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          'packages/oven/package.json',
          'packages/oven/bunfig.toml',
          'packages/kettle/package.json',
          'packages/kettle/bunfig.toml',
        ]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(
    ctx.runCommand.mock.calls.map(([command, options]) => [options.cwd, command.at(-1)]),
  ).toStrictEqual([
    ['/repo/packages/kettle', './src/boil.test.ts'],
    ['/repo/packages/oven', './src/heat.test.ts'],
  ]);
});

test.each([['--max-files=2'], ['--max-file=2']])(
  'it exits 2 for the option %s, which it does not declare',
  async (option) => {
    const ctx = setupTest();

    ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

    const exitCode = await runRelatedTests(
      [option, 'src/a.ts'],
      defineRig({}),
      { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
      {
        dietScript: '/diet.sh',
        probeWorkspaceRepo: () => Promise.resolve(false),
        readTrackedFiles: () => Promise.resolve([]),
        sources: { cwd: '/repo', probeFile: () => true },
        readWorkerCount: ctx.readWorkerCount,
        readImportEdges: ctx.readImportEdges,
        readBranchFiles: ctx.readBranchFiles,
        runCommand: ctx.runCommand,
        output: ctx.output,
      },
    );

    expect(exitCode).toBe(2);

    expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
      expect.toStartWith(`rig related: Unknown option '${option.split('=')[0]}'`),
    );

    expect(ctx.runCommand).not.toHaveBeenCalled();
  },
);

test('it exits 2 with the reason and runs no test for a worker count it refuses', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({
    kind: 'invalid',
    message: 'TEST_WORKERS is four; set it to a whole number above 0',
  });

  const exitCode = await runRelatedTests(
    ['src/a.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(2);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig related: TEST_WORKERS is four; set it to a whole number above 0\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it runs the unit tests that import a changed test helper and names each one', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  ctx.readImportEdges.mockResolvedValue([
    { importer: 'src/cart.test.ts', imported: 'src/test-utils/build-cart.ts' },
    { importer: 'src/till.test.ts', imported: 'src/cart.ts' },
  ]);

  const exitCode = await runRelatedTests(
    ['src/test-utils/build-cart.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve([
          'src/cart.ts',
          'src/cart.test.ts',
          'src/till.test.ts',
          'src/test-utils/build-cart.ts',
        ]),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect({
    exitCode,
    files: ctx.runCommand.mock.calls[0]?.[0].slice(-1),
    out: ctx.output.out.mock.calls,
  }).toStrictEqual({
    exitCode: 0,
    files: ['./src/cart.test.ts'],
    out: [
      [
        'rig related: runs 1 unit test file related to the branch\n  src/cart.test.ts, which imports src/test-utils/build-cart.ts\n',
      ],
    ],
  });
});

test('it reads the imports of every tracked script file, an ignored one too', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  await runRelatedTests(
    ['src/test-utils/build-cart.ts'],
    defineRig({ ignore: ['spike/**'] }),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve([
          'README.md',
          'src/cart.test.ts',
          'src/legacy.js',
          'src/types.d.ts',
          'src/view.tsx',
          'spike/oven.ts',
          'src/test-utils/build-cart.ts',
        ]),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(ctx.readImportEdges).toHaveBeenCalledExactlyOnceWith('/repo', [
    'src/cart.test.ts',
    'src/legacy.js',
    'src/view.tsx',
    'spike/oven.ts',
    'src/test-utils/build-cart.ts',
  ]);
});

test('it runs the tests under the bunfig of a changed test helper that no unit test imports', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  await runRelatedTests(
    ['test-utils/preload-oven.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['test-utils/preload-oven.ts', 'src/a.test.ts']),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect({
    files: ctx.runCommand.mock.calls.map(([command]) => command.at(-1)),
    out: ctx.output.out.mock.calls,
  }).toStrictEqual({
    files: ['./src/a.test.ts'],
    out: [
      [
        'rig related: runs 1 unit test file related to the branch\n  src/a.test.ts, a test under the same bunfig as test-utils/preload-oven.ts, which no unit test imports\n',
      ],
    ],
  });
});

test('it says the changed test helper reaches no unit test, and exits 0, when the repo has none', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  const exitCode = await runRelatedTests(
    ['test-utils/start-oven.ts'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve(['test-utils/start-oven.ts']),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(0);

  expect(ctx.output.out).toHaveBeenCalledExactlyOnceWith(
    'rig related: runs no tests, because no unit test sits beside a changed file, imports test-utils/start-oven.ts or runs under it\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});

test('it runs the first 50 of 51 related test files and says CI runs the rest', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });
  ctx.runCommand.mockResolvedValue(1);

  const paths = Array.from({ length: 51 }, (_, index) => `src/t${index}.test.ts`);

  const exitCode = await runRelatedTests(
    paths,
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(1);

  expect(ctx.runCommand.mock.calls[0]?.[0].slice(-50)).toStrictEqual(
    paths.slice(0, 50).map((path) => `./${path}`),
  );

  expect(ctx.output.out).toHaveBeenCalledExactlyOnceWith(
    expect.toStartWith(
      'rig related: runs 50 of the 51 unit test files related to the branch, the nearest first, because 50 is the cap; CI runs the rest\n  src/t0.test.ts, which the branch changes\n',
    ),
  );
});

test('it runs a test from each package under a changed root bunfig.toml', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  await runRelatedTests(
    ['bunfig.toml'],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(true),
      readTrackedFiles: () =>
        Promise.resolve([
          'bunfig.toml',
          'package.json',
          'packages/oven/package.json',
          'packages/oven/src/bake.test.ts',
          'packages/oven/src/heat.test.ts',
          'packages/till/package.json',
          'packages/till/src/pay.test.ts',
        ]),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(ctx.runCommand.mock.calls[0]?.[0].slice(-3)).toStrictEqual([
    './packages/oven/src/bake.test.ts',
    './packages/till/src/pay.test.ts',
    './packages/oven/src/heat.test.ts',
  ]);

  expect(ctx.readImportEdges).not.toHaveBeenCalled();
});

test('it runs the tests that a changed bunfig, which the config names, runs', async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });

  await runRelatedTests(
    ['bunfig.window.toml'],
    defineRig({
      bunfigs: [{ path: 'bunfig.window.toml', files: ['packages/shop/**/*.test.tsx'] }],
    }),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () =>
        Promise.resolve([
          'bunfig.window.toml',
          'packages/shop/src/counter.test.tsx',
          'packages/shop/src/price.test.ts',
        ]),
      sources: { cwd: '/repo', probeFile: () => false },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(ctx.runCommand.mock.calls.map(([command]) => command.slice(-1))).toStrictEqual([
    ['./packages/shop/src/counter.test.tsx'],
  ]);
});

test("it runs the tests beside the branch's changed files when it gets no paths", async () => {
  const ctx = setupTest();

  ctx.readWorkerCount.mockResolvedValue({ kind: 'count', count: 2 });
  ctx.readBranchFiles.mockResolvedValue({ kind: 'files', paths: ['src/a.ts', 'src/gone.ts'] });

  const exitCode = await runRelatedTests(
    [],
    defineRig({}),
    { repoRoot: '/repo', environment: { PATH: '/usr/bin' }, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: (path) => path === '/repo/src/a.test.ts' },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(0);
  expect(ctx.readBranchFiles).toHaveBeenCalledExactlyOnceWith('/repo', { PATH: '/usr/bin' });
  expect(ctx.runCommand.mock.calls[0]?.[0]).toContain('./src/a.test.ts');
});

test("it exits 2 with the reason and runs no test when it cannot read the branch's changed files", async () => {
  const ctx = setupTest();

  ctx.readBranchFiles.mockResolvedValue({
    kind: 'invalid',
    message: 'origin/main is missing; run git fetch origin main',
  });

  const exitCode = await runRelatedTests(
    [],
    defineRig({}),
    { repoRoot: '/repo', environment: {}, signal: ctx.signal, runID: '4417' },
    {
      dietScript: '/diet.sh',
      probeWorkspaceRepo: () => Promise.resolve(false),
      readTrackedFiles: () => Promise.resolve([]),
      sources: { cwd: '/repo', probeFile: () => true },
      readWorkerCount: ctx.readWorkerCount,
      readImportEdges: ctx.readImportEdges,
      readBranchFiles: ctx.readBranchFiles,
      runCommand: ctx.runCommand,
      output: ctx.output,
    },
  );

  expect(exitCode).toBe(2);

  expect(ctx.output.err).toHaveBeenCalledExactlyOnceWith(
    'rig related: origin/main is missing; run git fetch origin main\n',
  );

  expect(ctx.runCommand).not.toHaveBeenCalled();
});
