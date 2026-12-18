import { expect, test } from 'bun:test';
import { buildSquashLengthError, buildSquashSuffix } from './build-squash-length-error.ts';

test.each([
  { number: 12, suffix: ' (#12)' },
  { number: 2203, suffix: ' (#2203)' },
  { number: 12_345, suffix: ' (#12345)' },
  { number: undefined, suffix: ' (#9999)' },
])('it builds the suffix $suffix for the number $number', (row) => {
  expect(buildSquashSuffix(row.number)).toBe(row.suffix);
});

test.each([
  {
    length: 65,
    number: 2203,
    error:
      'the title is 65 characters, and a squash merge adds " (#2203)", which makes 73; keep the title to 64 or fewer',
  },
  {
    length: 66,
    number: 12,
    error:
      'the title is 66 characters, and a squash merge adds " (#12)", which makes 72; keep the title to 66 or fewer',
  },
  {
    length: 64,
    number: 12_345,
    error:
      'the title is 64 characters, and a squash merge adds " (#12345)", which makes 73; keep the title to 63 or fewer',
  },
  {
    length: 65,
    number: undefined,
    error:
      'the title is 65 characters, and a squash merge adds " (#<number>)" for the PR\'s number, which takes 8 characters when the number has 4 digits and makes 73; keep the title to 64 or fewer',
  },
  {
    length: 72,
    number: 2203,
    error:
      'the title is 72 characters, and a squash merge adds " (#2203)", which makes 80; keep the title to 64 or fewer',
  },
])('it explains a $length-character title with the number $number', (row) => {
  expect(buildSquashLengthError(row.length, row.number)).toBe(row.error);
});
