import { expect, test } from 'bun:test';
import { isSameTree } from './is-same-tree.ts';

test.each([
  ['the same files', new Map([['a.txt', { sha: '1', mode: '100644' }]]), true],
  ['a changed blob', new Map([['a.txt', { sha: '2', mode: '100644' }]]), false],
  ['a changed mode', new Map([['a.txt', { sha: '1', mode: '100755' }]]), false],
  [
    'an extra file',
    new Map([
      ['a.txt', { sha: '1', mode: '100644' }],
      ['b.txt', { sha: '3', mode: '100644' }],
    ]),
    false,
  ],
  ['another path', new Map([['b.txt', { sha: '1', mode: '100644' }]]), false],
])('#isSameTree compares %s', (_title, other, expected) => {
  const base = new Map([['a.txt', { sha: '1', mode: '100644' }]]);

  expect(isSameTree(base, other)).toBe(expected);
});
