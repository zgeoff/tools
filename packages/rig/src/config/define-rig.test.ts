import { expect, test } from 'bun:test';
import { defineRig } from './define-rig.ts';

test('it resolves the built-in lanes when nothing is declared', () => {
  const config = defineRig({});

  expect(config.lanes.map((lane) => lane.name)).toStrictEqual([
    'unit',
    'e2e',
    'browser',
    'docker',
    'host',
    'agent-sdk',
    'model-api',
  ]);

  expect(config.lanes.find((lane) => lane.name === 'browser')).toStrictEqual({
    name: 'browser',
    suffix: '.browser',
    limitMs: 10_000,
    parallel: 1,
    memory: null,
    testMemoryBytes: 1_073_741_824,
    start: null,
    stop: null,
  });
});

test('it gives a declared lane the default suffix and one process per file', () => {
  const config = defineRig({ lanes: { kiln: { limit: '15s' } } });

  expect(config.lanes.find((lane) => lane.name === 'kiln')).toStrictEqual({
    name: 'kiln',
    suffix: '.kiln',
    limitMs: 15_000,
    parallel: 1,
    memory: null,
    testMemoryBytes: 1_073_741_824,
    start: null,
    stop: null,
  });
});

test('it reads a millisecond limit, a suffix, a memory budget and hook paths on a declared lane', () => {
  const config = defineRig({
    lanes: {
      kiln: {
        suffix: '.oven',
        limit: '1500ms',
        memory: '8G',
        start: './test-utils/start-kiln.ts',
        stop: 'test-utils/stop-kiln.ts',
      },
    },
  });

  expect(config.lanes.find((lane) => lane.name === 'kiln')).toStrictEqual({
    name: 'kiln',
    suffix: '.oven',
    limitMs: 1500,
    parallel: 1,
    memory: '8G',
    testMemoryBytes: 1_073_741_824,
    start: './test-utils/start-kiln.ts',
    stop: 'test-utils/stop-kiln.ts',
  });
});

test('it lets a declaration override the limit, memory and hooks of a built-in lane', () => {
  const config = defineRig({
    lanes: { docker: { limit: '30s', memory: '2G', start: 'test-utils/start-docker.ts' } },
  });

  expect(config.lanes.find((lane) => lane.name === 'docker')).toStrictEqual({
    name: 'docker',
    suffix: '.docker',
    limitMs: 30_000,
    parallel: 1,
    memory: '2G',
    testMemoryBytes: 1_073_741_824,
    start: 'test-utils/start-docker.ts',
    stop: null,
  });
});

test('it lets the unit lane take a memory budget', () => {
  expect(
    defineRig({ lanes: { unit: { memory: '4G' } } }).lanes.find((lane) => lane.name === 'unit')
      ?.memory,
  ).toBe('4G');
});

test('it gives the unit lane a 100 MiB test memory limit by default', () => {
  expect(defineRig({}).lanes.find((lane) => lane.name === 'unit')?.testMemoryBytes).toStrictEqual(
    104_857_600,
  );
});

test('it lets the unit lane take a test memory limit', () => {
  expect(
    defineRig({ lanes: { unit: { testMemory: '64M' } } }).lanes.find((lane) => lane.name === 'unit')
      ?.testMemoryBytes,
  ).toBe(67_108_864);
});

test.each([
  ['512K', 524_288],
  ['2G', 2_147_483_648],
  ['4096', 4096],
])('it reads the test memory limit %s as %d bytes', (testMemory, bytes) => {
  expect(
    defineRig({ lanes: { kiln: { limit: '15s', testMemory } } }).lanes.find(
      (lane) => lane.name === 'kiln',
    )?.testMemoryBytes,
  ).toBe(bytes);
});

test('it lets the e2e lane take a limit, a memory budget and hooks', () => {
  const config = defineRig({
    lanes: {
      e2e: {
        limit: '20s',
        memory: '2G',
        start: 'test-utils/pack.ts',
        stop: 'test-utils/unpack.ts',
      },
    },
  });

  expect(config.lanes.find((lane) => lane.name === 'e2e')).toStrictEqual({
    name: 'e2e',
    suffix: null,
    limitMs: 20_000,
    parallel: 1,
    memory: '2G',
    testMemoryBytes: 1_073_741_824,
    start: 'test-utils/pack.ts',
    stop: 'test-utils/unpack.ts',
  });
});

test.each([
  [{ kiln: {} }, 'lane "kiln" needs a limit'],
  [{ kiln: { limit: '15' } }, 'lane "kiln" has the limit "15"'],
  [{ docker: { limit: '0s' } }, 'lane "docker" has the limit "0s"'],
  [{ kiln: { limit: '15s', memory: '8GB' } }, 'lane "kiln" has the memory "8GB"'],
  [{ kiln: { limit: '15s', testMemory: '100MB' } }, 'lane "kiln" has the testMemory "100MB"'],
  [{ unit: { testMemory: '0M' } }, 'lane "unit" has the testMemory "0M"'],
  [
    { unit: { testMemory: '9007199254740992' } },
    'lane "unit" has the testMemory "9007199254740992"',
  ],
  [{ kiln: { limit: '15s', suffix: 'kiln' } }, 'lane "kiln" has the suffix "kiln"'],
  [{ kiln: { limit: '15s', start: '/abs/start.ts' } }, 'lane "kiln" has the start "/abs/start.ts"'],
  [{ kiln: { limit: '15s', stop: '' } }, 'lane "kiln" has the stop ""'],
  [{ Kiln: { limit: '15s' } }, 'the lane name "Kiln"'],
  [{ init: { limit: '15s' } }, 'the lane name "init" is a rig command'],
  [{ related: { limit: '15s' } }, 'the lane name "related" is a rig command'],
  [{ unit: { suffix: '.unit' } }, 'lane "unit" declares suffix'],
  [{ unit: { limit: '9s' } }, 'lane "unit" declares limit'],
  [{ unit: { start: 'start.ts' } }, 'lane "unit" declares start'],
  [{ unit: { stop: 'stop.ts' } }, 'lane "unit" declares stop'],
  [{ e2e: { suffix: '.e2e' } }, 'lane "e2e" declares suffix'],
  [{ browser: { start: 'start.ts' } }, 'lane "browser" declares a start or a stop'],
  [{ browser: { stop: 'stop.ts' } }, 'lane "browser" declares a start or a stop'],
  [{ kiln: { limit: '15s', suffix: '.docker' } }, 'both use the suffix ".docker"'],
  [
    { smoke: { limit: '60s', suffix: '.e2e' } },
    'lane "smoke" has the suffix ".e2e", which the e2e lane reserves',
  ],
  [
    { smoke: { limit: '60s', suffix: '.unit' } },
    'lane "smoke" has the suffix ".unit", which the unit lane reserves',
  ],
  [{ host: { suffix: '.e2e' } }, 'lane "host" has the suffix ".e2e", which the e2e lane reserves'],
])('it refuses the declaration %j', (lanes, message) => {
  expect(() => defineRig({ lanes })).toThrow(message);
});

function setupTest() {
  const cliProgram = {
    package: 'packages/kettle',
    source: 'src/cli.ts',
    build: 'bun build src/cli.ts --outfile dist/cli.js',
    artifact: 'dist/cli.js',
  };

  return { cliProgram };
}

test('it resolves a declared program and a bench lane', () => {
  const ctx = setupTest();

  const config = defineRig({
    lanes: { kiln: { limit: '15s' } },
    programs: { 'kettle-cli': ctx.cliProgram },
    bench: { lane: 'kiln' },
  });

  expect(config.programs).toStrictEqual({ 'kettle-cli': ctx.cliProgram });
  expect(config.benchLane).toBe('kiln');
});

test('it resolves no programs and no bench lane when none is declared', () => {
  const config = defineRig({});

  expect(config.programs).toStrictEqual({});
  expect(config.benchLane).toBeNull();
});

test.each([
  ['a name with a capital', 'Kettle', {}, 'the program name "Kettle" must be lowercase'],
  ['a name that starts with a digit', '1kettle', {}, 'the program name "1kettle" must be'],
  [
    'an empty package',
    'kettle',
    { package: '' },
    'program "kettle" needs a package, a non-empty path',
  ],
  [
    'an absolute source',
    'kettle',
    { source: '/src/cli.ts' },
    'program "kettle" has the source "/src/cli.ts", which must be a relative path',
  ],
  [
    'an artifact that climbs out of the package',
    'kettle',
    { artifact: '../dist/cli.js' },
    'program "kettle" has the artifact "../dist/cli.js", which must be a relative path',
  ],
  ['a blank build', 'kettle', { build: ' ' }, 'program "kettle" needs a build, a shell command'],
])('it refuses a program with %s', (_title, name, override, message) => {
  const ctx = setupTest();

  expect(() =>
    defineRig({ programs: { [name]: { ...ctx.cliProgram, ...override } } }),
  ).toThrowWithMessage(Error, new RegExp(`^rig\\.config\\.ts: ${message}`, 'u'));
});

test('it refuses a bench lane that names no lane', () => {
  expect(() => defineRig({ bench: { lane: 'kiln' } })).toThrowWithMessage(
    Error,
    'rig.config.ts: bench.lane "kiln" names no lane',
  );
});

test('it resolves the declared ignore patterns in their order', () => {
  const config = defineRig({ ignore: ['docs/drafts/**', 'notes/**'] });

  expect(config.ignore).toStrictEqual(['docs/drafts/**', 'notes/**']);
});

test('it resolves no ignore patterns when none is declared', () => {
  expect(defineRig({}).ignore).toStrictEqual([]);
});

test.each([
  [''],
  ['/srv/drafts/**'],
  ['../drafts/**'],
  ['docs/../../drafts/**'],
  ['./docs/drafts/**'],
])('it refuses the ignore pattern %j', (pattern) => {
  expect(() => defineRig({ ignore: [pattern] })).toThrowWithMessage(
    Error,
    `rig.config.ts: the ignore pattern ${JSON.stringify(pattern)} must be a non-empty glob relative to the repo root, with no "." or ".." segment`,
  );
});

test('it resolves the declared bunfigs in their order', () => {
  const config = defineRig({
    bunfigs: [
      { path: 'bunfig.window.toml', files: ['packages/shop/**/*.test.tsx'] },
      { path: 'config/bunfig.db.toml', files: ['packages/till/**'] },
    ],
  });

  expect(config.bunfigs).toStrictEqual([
    { path: 'bunfig.window.toml', files: ['packages/shop/**/*.test.tsx'] },
    { path: 'config/bunfig.db.toml', files: ['packages/till/**'] },
  ]);
});

test('it resolves no bunfigs when none is declared', () => {
  expect(defineRig({}).bunfigs).toStrictEqual([]);
});

test.each([
  ['bunfig.window.json'],
  ['/srv/bunfig.window.toml'],
  ['../bunfig.window.toml'],
  ['./bunfig.window.toml'],
])('it refuses the bunfig path %j', (path) => {
  expect(() => defineRig({ bunfigs: [{ path, files: ['packages/shop/**'] }] })).toThrowWithMessage(
    Error,
    `rig.config.ts: the bunfig path ${JSON.stringify(path)} must be a .toml file relative to the repo root, with no "." or ".." segment`,
  );
});

test('it refuses a bunfig with no file globs', () => {
  expect(() =>
    defineRig({ bunfigs: [{ path: 'bunfig.window.toml', files: [] }] }),
  ).toThrowWithMessage(
    Error,
    'rig.config.ts: the bunfig "bunfig.window.toml" needs files, a list of globs',
  );
});

test.each([['../shop/**'], ['./packages/shop/**']])(
  'it refuses the bunfig file glob %j',
  (pattern) => {
    expect(() =>
      defineRig({ bunfigs: [{ path: 'bunfig.window.toml', files: [pattern] }] }),
    ).toThrowWithMessage(
      Error,
      `rig.config.ts: the bunfig "bunfig.window.toml" file glob ${JSON.stringify(pattern)} must be a non-empty glob relative to the repo root, with no "." or ".." segment`,
    );
  },
);

test('it refuses a test memory size that is no string, which a JavaScript config can hold', () => {
  const kiln = { limit: '15s' };

  Reflect.set(kiln, 'testMemory', 100);

  expect(() => defineRig({ lanes: { kiln } })).toThrowWithMessage(
    TypeError,
    /lane "kiln" has a testMemory that is no string/u,
  );
});
