import { expect, test } from 'bun:test';
import { pickMainRecheck } from './pick-main-recheck.ts';

test.each([
  { title: 'main still at the commit the run read', read: 'a', current: 'a', expected: 'proceed' },
  { title: 'main at a newer commit', read: 'a', current: 'b', expected: 'moved' },
  { title: 'a main that is gone', read: 'a', current: null, expected: 'moved' },
])('#pickMainRecheck picks $expected for $title', (row) => {
  expect(pickMainRecheck(row.read, row.current)).toBe(row.expected);
});
