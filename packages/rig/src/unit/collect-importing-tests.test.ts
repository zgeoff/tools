import { expect, test } from 'bun:test';
import { collectImportingTests } from './collect-importing-tests.ts';

test('it collects the tests that import a helper directly and through other files, nearest first', () => {
  const edges = [
    { importer: 'src/till.test.ts', imported: 'src/test-utils/index.ts' },
    { importer: 'src/test-utils/index.ts', imported: 'src/test-utils/build-cart.ts' },
    { importer: 'src/cart.test.ts', imported: 'src/test-utils/build-cart.ts' },
  ];

  expect(
    collectImportingTests(
      ['src/test-utils/build-cart.ts'],
      edges,
      new Set(['src/cart.test.ts', 'src/till.test.ts']),
    ),
  ).toStrictEqual([
    {
      kind: 'importer',
      test: 'src/cart.test.ts',
      helper: 'src/test-utils/build-cart.ts',
      depth: 1,
    },
    {
      kind: 'importer',
      test: 'src/till.test.ts',
      helper: 'src/test-utils/build-cart.ts',
      depth: 2,
    },
  ]);
});

test('it leaves out an importer that is no unit test, such as a lane test', () => {
  const edges = [{ importer: 'src/oven.docker.test.ts', imported: 'test-utils/start-oven.ts' }];

  expect(collectImportingTests(['test-utils/start-oven.ts'], edges, new Set())).toBeEmpty();
});

test('it ends on an import cycle and takes each test once across helpers', () => {
  const edges = [
    { importer: 'test-utils/a.ts', imported: 'test-utils/b.ts' },
    { importer: 'test-utils/b.ts', imported: 'test-utils/a.ts' },
    { importer: 'src/cart.test.ts', imported: 'test-utils/a.ts' },
  ];

  expect(
    collectImportingTests(
      ['test-utils/a.ts', 'test-utils/b.ts'],
      edges,
      new Set(['src/cart.test.ts']),
    ),
  ).toStrictEqual([
    { kind: 'importer', test: 'src/cart.test.ts', helper: 'test-utils/a.ts', depth: 1 },
  ]);
});

test('it gives a test that two changed helpers reach the nearer one, whatever their order', () => {
  const edges = [
    { importer: 'test-utils/b.ts', imported: 'test-utils/a.ts' },
    { importer: 'src/cart.test.ts', imported: 'test-utils/b.ts' },
  ];

  expect(
    collectImportingTests(
      ['test-utils/a.ts', 'test-utils/b.ts'],
      edges,
      new Set(['src/cart.test.ts']),
    ),
  ).toStrictEqual([
    { kind: 'importer', test: 'src/cart.test.ts', helper: 'test-utils/b.ts', depth: 1 },
  ]);
});
