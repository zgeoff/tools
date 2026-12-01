import { expect, test } from 'bun:test';
import { collectUnimportedHelperTests } from './collect-unimported-helper-tests.ts';

test('it takes the tests under the bunfig.toml of the package that holds the helper', () => {
  expect(
    collectUnimportedHelperTests('packages/oven/src/test-utils/preload.ts', {
      bunfigs: [],
      trackedFiles: [
        'packages/oven/package.json',
        'packages/oven/bunfig.toml',
        'packages/till/package.json',
      ],
      unitTests: ['packages/oven/src/heat.test.ts', 'packages/till/src/pay.test.ts'],
    }),
  ).toStrictEqual([
    {
      kind: 'unimported',
      test: 'packages/oven/src/heat.test.ts',
      helper: 'packages/oven/src/test-utils/preload.ts',
      bunfig: 'packages/oven/bunfig.toml',
    },
  ]);
});
