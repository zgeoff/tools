import { expect, test } from 'bun:test';
import { collectAllowances } from './collect-allowances.ts';

function setupTest() {
  return { collectAllowances };
}

test('#collectAllowances covers the key below a comment that stands alone', () => {
  const ctx = setupTest();

  const allowances = ctx.collectAllowances([
    'jobs:',
    '  # chex-allow main-only-job-in-pr: the build takes 2 minutes',
    '  build:',
  ]);

  expect([...allowances.covered]).toStrictEqual(['main-only-job-in-pr:3']);
  expect(allowances.faults).toStrictEqual([]);
});

test('#collectAllowances covers the key that holds a trailing comment', () => {
  const ctx = setupTest();

  const allowances = ctx.collectAllowances([
    'jobs:',
    '  build: # chex-allow path-filter: the filter guards a docs-only job',
  ]);

  expect([...allowances.covered]).toStrictEqual(['path-filter:2']);
});

test('#collectAllowances covers the quoted key that holds a trailing comment', () => {
  const ctx = setupTest();

  const allowances = ctx.collectAllowances([
    'jobs:',
    "  'heavy': # chex-allow path-filter: the filter guards a docs-only job",
  ]);

  expect([...allowances.covered]).toStrictEqual(['path-filter:2']);
});

test.each([
  ['a quoted value', ['jobs:', '  build:', '    name: "# chex-allow path-filter: a docs job"']],
  ['a plain value', ['jobs:', '  build:', '    name: build#chex-allow path-filter: x']],
  [
    'a block scalar',
    ['jobs:', '  build:', '    run: |', '      # chex-allow path-filter: a docs job'],
  ],
  ['a quoted key', ['jobs:', '  "# chex-allow path-filter: a docs job":']],
])('#collectAllowances reads no comment in %s', (_title, lines) => {
  const ctx = setupTest();
  const allowances = ctx.collectAllowances(lines);

  expect([[...allowances.covered], allowances.faults]).toStrictEqual([[], []]);
});

test.each([
  [
    '  # chex-allow path-filter',
    'chex-allow: the comment for path-filter gives no reason; write # chex-allow path-filter: <reason>',
  ],
  [
    '  # chex-allow path-filter:   ',
    'chex-allow: the comment for path-filter gives no reason; write # chex-allow path-filter: <reason>',
  ],
  [
    '  # chex-allow no-such-rule: because',
    'chex-allow: "no-such-rule" is not a rule; use one of main-only-job-in-pr, pr-gate-missing, main-run-concurrency, main-run-shape, release-shape, path-filter, hook-check-missing-in-ci, publish-outside-release',
  ],
  ['  # chex-allow', 'chex-allow: the comment names no rule; write # chex-allow <rule>: <reason>'],
])('#collectAllowances reports the comment %p', (text, message) => {
  const ctx = setupTest();
  const allowances = ctx.collectAllowances(['jobs:', text, '  build:']);

  expect(allowances.faults).toStrictEqual([{ line: 2, message }]);
  expect([...allowances.covered]).toStrictEqual([]);
});
