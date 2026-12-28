import { expect, test } from 'bun:test';
import { parseCIPlan } from './parse-ci-plan.ts';

test('it plans the standard list filtered to package.json when there is no file', () => {
  const outcome = parseCIPlan({
    settingsText: undefined,
    packageScripts: { lint: 'oxlint', test: 'bun test', build: 'tsc', 'format:check': 'oxfmt' },
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: ['format:check', 'lint', 'test'],
      nodeVersion: null,
      timeoutMinutes: 20,
      slowTests: {},
      imagePins: {},
    },
  });
});

test.each([
  ['a file with no scripts', 'timeout-minutes: 15\n', 15],
  ['a file with only a comment', '# nothing set yet\n', 20],
])('it plans the standard list for %s', (_, settingsText, timeoutMinutes) => {
  const outcome = parseCIPlan({
    settingsText,
    packageScripts: { lint: 'oxlint', test: 'bun test', typecheck: 'tsgo' },
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: ['lint', 'typecheck', 'test'],
      nodeVersion: null,
      timeoutMinutes,
      slowTests: {},
      imagePins: {},
    },
  });
});

test('it plans no scripts for an empty scripts list', () => {
  const outcome = parseCIPlan({
    settingsText: 'scripts: []\n',
    packageScripts: { lint: 'oxlint' },
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: { scripts: [], nodeVersion: null, timeoutMinutes: 20, slowTests: {}, imagePins: {} },
  });
});

test('it plans an empty list without error when there is no package.json', () => {
  const outcome = parseCIPlan({ settingsText: undefined, packageScripts: undefined });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: { scripts: [], nodeVersion: null, timeoutMinutes: 20, slowTests: {}, imagePins: {} },
  });
});

test('it plans an empty list for listed scripts when there is no package.json', () => {
  const outcome = parseCIPlan({ settingsText: 'scripts: [lint]\n', packageScripts: undefined });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: { scripts: [], nodeVersion: null, timeoutMinutes: 20, slowTests: {}, imagePins: {} },
  });
});

test('it reads every setting of the file', () => {
  const settingsText = `
scripts: [deadcode, format:check, lint, typecheck, boundaries, test]
node-version: 24
timeout-minutes: 15
slow-tests:
  e2e:
    run-when-changed: [src/**, e2e/**]
  images: always
  live-api: daily
  bundle: always-except-image-pins
image-pins:
  deploy/stack.yaml:
    - '^image: example\\.com/app@(sha256:\\w+)$'
`;

  const outcome = parseCIPlan({
    settingsText,
    packageScripts: {
      deadcode: 'knip',
      'format:check': 'oxfmt',
      lint: 'oxlint',
      typecheck: 'tsgo',
      boundaries: 'dep-cruise',
      test: 'bun test',
    },
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: ['deadcode', 'format:check', 'lint', 'typecheck', 'boundaries', 'test'],
      nodeVersion: '24',
      timeoutMinutes: 15,
      slowTests: {
        e2e: { runWhenChanged: ['src/**', 'e2e/**'] },
        images: 'always',
        'live-api': 'daily',
        bundle: 'always-except-image-pins',
      },
      imagePins: { 'deploy/stack.yaml': [String.raw`^image: example\.com/app@(sha256:\w+)$`] },
    },
  });
});

test('it keeps a slow test named __proto__', () => {
  const outcome = parseCIPlan({
    settingsText: 'slow-tests:\n  __proto__: always\n',
    packageScripts: undefined,
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: [],
      nodeVersion: null,
      timeoutMinutes: 20,
      slowTests: { ['__proto__']: 'always' },
      imagePins: {},
    },
  });
});

test('it keeps a script named like a shared check when its command is not one', () => {
  const outcome = parseCIPlan({
    settingsText: 'scripts: [uncommitted]\n',
    packageScripts: { uncommitted: 'echo ok' },
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: ['uncommitted'],
      nodeVersion: null,
      timeoutMinutes: 20,
      slowTests: {},
      imagePins: {},
    },
  });
});

test.each([
  ['an unknown top-level key', 'retries: 3\n', {}, 'unknown key "retries"'],
  [
    'a duplicate top-level key',
    'scripts: []\nscripts: [lint]\n',
    { lint: 'x' },
    'repeats a key at line 2',
  ],
  [
    'a duplicate key in a flow map',
    '{scripts: [], scripts: [lint]}\n',
    { lint: 'x' },
    'repeats a key',
  ],
  [
    'a duplicate nested key',
    'slow-tests:\n  e2e: always\n  e2e: daily\n',
    {},
    'repeats a key at line 3',
  ],
  [
    'a duplicate quoted top-level key',
    '"timeout-minutes": 5\ntimeout-minutes: 6\n',
    {},
    'repeats a key at line 2',
  ],
  ['a scalar root', 'lint\n', {}, 'must be a map of settings'],
  [
    'a script named twice',
    'scripts: [lint, lint]\n',
    { lint: 'x' },
    'names the script "lint" twice',
  ],
  [
    'a script package.json lacks',
    'scripts: [build]\n',
    { lint: 'x' },
    'defines no script of that name',
  ],
  ['a null scripts key', 'scripts:\n', { lint: 'x' }, 'scripts must be a list'],
  ['a scalar scripts key', 'scripts: lint\n', { lint: 'x' }, 'scripts must be a list'],
  ['a scripts list with a number', 'scripts: [1]\n', { lint: 'x' }, 'scripts must be a list'],
  ['the audit script', 'scripts: [audit]\n', { audit: 'bun audit' }, 'lists "audit"'],
  ['test:e2e', 'scripts: [test:e2e]\n', { 'test:e2e': 'x' }, 'a test lane'],
  ['test:browser', 'scripts: [test:browser]\n', { 'test:browser': 'x' }, 'a test lane'],
  ['test:docker', 'scripts: [test:docker]\n', { 'test:docker': 'x' }, 'a test lane'],
  ['test:host', 'scripts: [test:host]\n', { 'test:host': 'x' }, 'a test lane'],
  ['test:agent-sdk', 'scripts: [test:agent-sdk]\n', { 'test:agent-sdk': 'x' }, 'a test lane'],
  ['a script that runs a shared check', 'scripts: [docs]\n', { docs: 'chex prose' }, 'runs prose'],
  [
    'a script that runs a shared check through bun x',
    'scripts: [docs]\n',
    { docs: 'bun x @zgeoff/chex@1.2.3 length links' },
    'runs length, links',
  ],
  [
    'the check:docs script',
    'scripts: [check:docs]\n',
    { 'check:docs': 'echo ok' },
    'lists "check:docs"',
  ],
  ['a boolean node-version', 'node-version: true\n', {}, 'node-version must be a version'],
  ['an infinite node-version', 'node-version: .inf\n', {}, 'node-version must be a version'],
  ['a zero timeout-minutes', 'timeout-minutes: 0\n', {}, 'timeout-minutes must be a whole number'],
  ['a slow-tests list', 'slow-tests: [e2e]\n', {}, 'slow-tests must be a map'],
  [
    'a slow test with a bad word',
    'slow-tests:\n  e2e: weekly\n',
    {},
    'slow-tests entry "e2e" is not valid',
  ],
  [
    'a slow test with no globs',
    'slow-tests:\n  e2e:\n    run-when-changed: []\n',
    {},
    'slow-tests entry "e2e" is not valid',
  ],
  [
    'a slow test with a non-string glob',
    'slow-tests:\n  e2e:\n    run-when-changed: [1]\n',
    {},
    'slow-tests entry "e2e" is not valid',
  ],
  [
    'a slow test with a key that is not run-when-changed',
    'slow-tests:\n  e2e:\n    run-if: [src/**]\n',
    {},
    'unknown key "run-if"',
  ],
  ['an image-pins list', 'image-pins: [stack.yaml]\n', {}, 'image-pins must be a map'],
  [
    'a file with no image pin patterns',
    'image-pins:\n  stack.yaml: []\n',
    {},
    'image-pins entry "stack.yaml" is not valid',
  ],
  [
    'an image pin pattern with no capture group',
    'image-pins:\n  stack.yaml: [app@sha256]\n',
    {},
    'image-pins entry "stack.yaml" is not valid',
  ],
  [
    'an image pin pattern that is no regular expression',
    'image-pins:\n  stack.yaml: ["app@(sha256"]\n',
    {},
    'image-pins entry "stack.yaml" is not valid',
  ],
  [
    'an image pin pattern that ends in a backslash',
    "image-pins:\n  stack.yaml: ['()|\\']\n",
    {},
    'image-pins entry "stack.yaml" is not valid',
  ],
  [
    'an image pin with no path',
    'image-pins:\n  "": [app@(sha256)]\n',
    {},
    'image-pins entry "" is not valid',
  ],
  ['invalid YAML', 'scripts: [lint\n', {}, 'is not valid YAML'],
])('it reports %s', (_, settingsText, packageScripts, expected) => {
  const outcome = parseCIPlan({ settingsText, packageScripts });

  expect(outcome).toMatchObject({
    kind: 'invalid',
    errors: expect.arrayContaining([expect.stringContaining(expected)]),
  });
});
