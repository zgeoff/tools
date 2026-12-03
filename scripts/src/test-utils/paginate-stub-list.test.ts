import { expect, test } from 'bun:test';
import { paginateStubList } from './paginate-stub-list.ts';

test('it cuts a page at the smaller of the requested size and the limit', () => {
  const url = new URL('https://api.github.com/list?per_page=100&page=2');

  expect(paginateStubList(url, 2, ['a', 'b', 'c', 'd', 'e'])).toStrictEqual(['c', 'd']);
});

test('it gives an empty page past the end', () => {
  const url = new URL('https://api.github.com/list?per_page=100&page=4');

  expect(paginateStubList(url, 2, ['a', 'b', 'c'])).toStrictEqual([]);
});
