import { expect, test } from 'bun:test';
import { parseCIPlan } from './parse-ci-plan.ts';

function setupTest() {
  return {
    definedScripts: [
      'audit',
      'deadcode',
      'format:check',
      'lint',
      'typecheck',
      'test',
      'boundaries',
    ],
  };
}

test('it plans the standard list filtered to package.json when there is no file', () => {
  const outcome = parseCIPlan({
    settingsText: undefined,
    definedScripts: ['lint', 'test', 'build', 'format:check'],
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: ['format:check', 'lint', 'test'],
      nodeVersion: null,
      timeoutMinutes: 20,
      slowTests: {},
    },
  });
});

test('it plans the standard list when the file has no scripts', () => {
  const ctx = setupTest();

  const outcome = parseCIPlan({
    settingsText: 'timeout-minutes: 15\n',
    definedScripts: ctx.definedScripts,
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: {
      scripts: ['format:check', 'lint', 'typecheck', 'deadcode', 'test'],
      nodeVersion: null,
      timeoutMinutes: 15,
      slowTests: {},
    },
  });
});

test('it plans no scripts for an empty scripts list', () => {
  const ctx = setupTest();

  const outcome = parseCIPlan({
    settingsText: 'scripts: []\n',
    definedScripts: ctx.definedScripts,
  });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: { scripts: [], nodeVersion: null, timeoutMinutes: 20, slowTests: {} },
  });
});

test('it plans an empty list without error when there is no package.json', () => {
  const outcome = parseCIPlan({ settingsText: undefined, definedScripts: [] });

  expect(outcome).toStrictEqual({
    kind: 'planned',
    plan: { scripts: [], nodeVersion: null, timeoutMinutes: 20, slowTests: {} },
  });
});

test('it reads every setting of the file', () => {
  const ctx = setupTest();

  const settingsText = `
scripts: [deadcode, format:check, lint, typecheck, boundaries, test]
node-version: 24
timeout-minutes: 15
slow-tests:
  e2e:
    run-when-changed: [src/**, e2e/**]
  images: always
  live-api: daily
`;

  const outcome = parseCIPlan({ settingsText, definedScripts: ctx.definedScripts });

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
      },
    },
  });
});

test.each([
  ['an unknown top-level key', 'retries: 3\n', 'unknown key "retries"'],
  ['a script named twice', 'scripts: [lint, lint]\n', 'names the script "lint" twice'],
  ['a script package.json lacks', 'scripts: [build]\n', 'defines no script of that name'],
  ['the audit script', 'scripts: [audit]\n', 'lists "audit"'],
  ['test:e2e', 'scripts: [test:e2e]\n', 'a test lane'],
  ['test:browser', 'scripts: [test:browser]\n', 'a test lane'],
  ['test:docker', 'scripts: [test:docker]\n', 'a test lane'],
  ['test:host', 'scripts: [test:host]\n', 'a test lane'],
  ['test:agent-sdk', 'scripts: [test:agent-sdk]\n', 'a test lane'],
  ['a prose script', 'scripts: [prose]\n', 'repeats a shared check'],
  [
    'a slow test with a bad word',
    'slow-tests:\n  e2e: weekly\n',
    'slow-tests entry "e2e" is not valid',
  ],
  [
    'a slow test with no globs',
    'slow-tests:\n  e2e:\n    run-when-changed: []\n',
    'slow-tests entry "e2e" is not valid',
  ],
  [
    'a slow test with a key that is not run-when-changed',
    'slow-tests:\n  e2e:\n    run-if: [src/**]\n',
    'unknown key "run-if"',
  ],
  ['invalid YAML', 'scripts: [lint\n', 'is not valid YAML'],
])('it reports %s', (_, settingsText, expected) => {
  const ctx = setupTest();

  const outcome = parseCIPlan({
    settingsText,
    definedScripts: [
      ...ctx.definedScripts,
      'prose',
      'test:e2e',
      'test:browser',
      'test:docker',
      'test:host',
      'test:agent-sdk',
    ],
  });

  expect(outcome).toMatchObject({
    kind: 'invalid',
    errors: expect.arrayContaining([expect.stringContaining(expected)]),
  });
});
