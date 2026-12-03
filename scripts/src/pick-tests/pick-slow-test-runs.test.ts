import { expect, test } from 'bun:test';
import { pickSlowTestRuns } from './pick-slow-test-runs.ts';

test('it returns no rows for a repo with no slow tests', () => {
  expect(
    pickSlowTestRuns({
      event: 'push',
      only: [],
      slowTests: {},
      push: { kind: 'diff', matches: {} },
    }),
  ).toStrictEqual({ kind: 'picked', rows: [] });
});

test('it runs a daily test a dispatch names', () => {
  expect(
    pickSlowTestRuns({
      event: 'workflow_dispatch',
      only: ['nightly'],
      slowTests: { nightly: 'daily' },
      push: { kind: 'run-all', reason: 'not a push' },
    }),
  ).toStrictEqual({
    kind: 'picked',
    rows: [{ name: 'nightly', run: true, why: 'the dispatch names it' }],
  });
});

test('it refuses a dispatch that names a test slow-tests lacks', () => {
  expect(
    pickSlowTestRuns({
      event: 'workflow_dispatch',
      only: ['ghost'],
      slowTests: { real: 'always' },
      push: { kind: 'run-all', reason: 'not a push' },
    }),
  ).toStrictEqual({
    kind: 'refused',
    message: 'only names ghost, which slow-tests does not list; it lists real',
  });
});
