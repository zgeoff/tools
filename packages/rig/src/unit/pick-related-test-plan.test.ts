import { expect, test } from 'bun:test';
import { pickRelatedTestPlan } from './pick-related-test-plan.ts';

test('it keeps the first reason for a test that two changes reach', () => {
  expect(
    pickRelatedTestPlan({
      related: [
        { kind: 'sibling', test: 'src/cart.test.ts', source: 'src/cart.ts' },
        {
          kind: 'importer',
          test: 'src/cart.test.ts',
          helper: 'test-utils/build-cart.ts',
          depth: 1,
        },
        {
          kind: 'importer',
          test: 'src/till.test.ts',
          helper: 'test-utils/build-cart.ts',
          depth: 3,
        },
      ],
      shared: ['test-utils/build-cart.ts'],
      maxTestFiles: 50,
    }),
  ).toStrictEqual({
    kind: 'run',
    tests: [
      { kind: 'sibling', test: 'src/cart.test.ts', source: 'src/cart.ts' },
      { kind: 'importer', test: 'src/till.test.ts', helper: 'test-utils/build-cart.ts', depth: 3 },
    ],
    message:
      'runs 2 unit test files related to the branch\n  src/cart.test.ts, beside src/cart.ts\n  src/till.test.ts, which imports test-utils/build-cart.ts through other files',
  });
});

test('it cuts the run to the cap and counts the tests it leaves to CI', () => {
  expect(
    pickRelatedTestPlan({
      related: [
        { kind: 'bunfig', test: 'src/a.test.ts', bunfig: 'bunfig.toml' },
        { kind: 'bunfig', test: 'src/b.test.ts', bunfig: 'bunfig.toml' },
      ],
      shared: ['bunfig.toml'],
      maxTestFiles: 1,
    }),
  ).toStrictEqual({
    kind: 'run',
    tests: [{ kind: 'bunfig', test: 'src/a.test.ts', bunfig: 'bunfig.toml' }],
    message:
      'runs 1 of the 2 unit test files related to the branch, the nearest first, because 1 is the cap; CI runs the rest\n  src/a.test.ts, which runs under bunfig.toml',
  });
});
