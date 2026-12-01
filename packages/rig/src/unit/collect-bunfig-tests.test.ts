import { expect, test } from 'bun:test';
import { collectBunfigTests } from './collect-bunfig-tests.ts';

test('it spreads the tests of a root bunfig across packages, one from each in turn', () => {
  expect(
    collectBunfigTests('bunfig.toml', {
      bunfigs: [],
      trackedFiles: [
        'package.json',
        'packages/oven/package.json',
        'packages/till/package.json',
        'src/root.test.ts',
      ],
      unitTests: [
        'packages/oven/src/heat.test.ts',
        'packages/oven/src/bake.test.ts',
        'packages/till/src/pay.test.ts',
        'src/root.test.ts',
      ],
    }).map((entry) => entry.test),
  ).toStrictEqual([
    'src/root.test.ts',
    'packages/oven/src/bake.test.ts',
    'packages/till/src/pay.test.ts',
    'packages/oven/src/heat.test.ts',
  ]);
});

test('it takes only the tests of the package whose own bunfig.toml changes', () => {
  expect(
    collectBunfigTests('packages/oven/bunfig.toml', {
      bunfigs: [],
      trackedFiles: [
        'packages/oven/package.json',
        'packages/oven/bunfig.toml',
        'packages/till/package.json',
      ],
      unitTests: ['packages/oven/src/heat.test.ts', 'packages/till/src/pay.test.ts'],
    }),
  ).toStrictEqual([
    { kind: 'bunfig', test: 'packages/oven/src/heat.test.ts', bunfig: 'packages/oven/bunfig.toml' },
  ]);
});

test('it takes no test for a bunfig.toml that no run reads', () => {
  expect(
    collectBunfigTests('docs/bunfig.toml', {
      bunfigs: [],
      trackedFiles: ['docs/bunfig.toml'],
      unitTests: ['src/a.test.ts'],
    }),
  ).toBeEmpty();
});

test('it takes the tests of the default run and of a config entry that both read the root bunfig.toml', () => {
  expect(
    collectBunfigTests('bunfig.toml', {
      bunfigs: [{ path: 'bunfig.toml', files: ['apps/oven/**'] }],
      trackedFiles: ['bunfig.toml'],
      unitTests: ['apps/oven/heat.test.ts', 'apps/till/pay.test.ts'],
    }).map((entry) => entry.test),
  ).toStrictEqual(['apps/oven/heat.test.ts', 'apps/till/pay.test.ts']);
});
