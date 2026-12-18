import { expect, test } from 'bun:test';
import { findPrNumber } from './find-pr-number.ts';

test.each([
  { target: '12', expected: 12 },
  { target: '12345', expected: 12_345 },
  { target: 'https://github.com/acme/widgets/pull/2203', expected: 2203 },
  { target: 'https://github.com/acme/widgets/pull/2203/files', expected: 2203 },
  { target: '#12', expected: 12 },
  { target: '12-fix', expected: undefined },
  { target: 'https://github.com/acme/widgets/pull/2203?x=1', expected: 2203 },
  { target: 'https://github.com/acme/widgets/pull/2203#issuecomment-1', expected: 2203 },
  { target: 'my-branch', expected: undefined },
  { target: undefined, expected: undefined },
])('it finds $expected in the edit target $target', (row) => {
  expect(findPrNumber(row.target)).toBe(row.expected);
});
