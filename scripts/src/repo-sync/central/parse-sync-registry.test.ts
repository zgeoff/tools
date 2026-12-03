import { expect, test } from 'bun:test';
import { parseSyncRegistry } from './parse-sync-registry.ts';

test('it parses each repo with its flag and lists', () => {
  const registry = parseSyncRegistry({
    'example/kettle': { central: true, include: ['workflow-pr'], skip: [] },
    'example/teapot': { central: false, include: [], skip: ['socket'] },
  });

  expect(registry).toStrictEqual(
    new Map([
      ['example/kettle', { central: true, include: ['workflow-pr'], skip: [] }],
      ['example/teapot', { central: false, include: [], skip: ['socket'] }],
    ]),
  );
});

test.each([
  ['a list instead of an object', []],
  ['a repo with a text flag', { 'example/kettle': { central: 'yes', include: [], skip: [] } }],
  ['a repo with no include list', { 'example/kettle': { central: true, skip: [] } }],
  [
    'a repo with a skip list of numbers',
    { 'example/kettle': { central: true, include: [], skip: [1] } },
  ],
  [
    'a repo that includes an entry twice',
    { 'example/kettle': { central: true, include: ['hook-start', 'hook-start'], skip: [] } },
  ],
  ['a key with no owner', { kettle: { central: true, include: [], skip: [] } }],
])('it returns null for %s', (_title, value) => {
  expect(parseSyncRegistry(value)).toBeNull();
});
