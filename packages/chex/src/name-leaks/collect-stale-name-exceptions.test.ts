import { expect, test } from 'bun:test';
import { collectStaleNameExceptions } from './collect-stale-name-exceptions.ts';

test('it finds a name exception that matches nothing', () => {
  const stale = collectStaleNameExceptions([], [{ where: 'packages/kettle', names: ['teapot'] }]);

  expect(stale).toStrictEqual([
    'the exception for teapot in packages/kettle matches nothing. Delete it.',
  ]);
});

test('it finds no stale name exception while the name is held', () => {
  const stale = collectStaleNameExceptions(
    [{ file: 'packages/kettle/src/boil.ts', name: 'teapot' }],
    [{ where: 'packages/kettle', names: ['teapot'] }],
  );

  expect(stale).toStrictEqual([]);
});

test('it finds a name exception outside the folders that the leaks come from', () => {
  const stale = collectStaleNameExceptions(
    [{ file: 'packages/kettle/src/boil.ts', name: 'teapot' }],
    [{ where: 'packages/urn', names: ['teapot'] }],
  );

  expect(stale).toStrictEqual([
    'the exception for teapot in packages/urn matches nothing. Delete it.',
  ]);
});
