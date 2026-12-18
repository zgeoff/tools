import { expect, test } from 'bun:test';
import { collectTitleLengthErrors } from './collect-title-length-errors.ts';

test.each([
  { length: 64, number: 2203, errors: [] },
  {
    length: 65,
    number: 2203,
    errors: [
      'the title is 65 characters, and a squash merge adds " (#2203)", which makes 73; keep the title to 64 or fewer',
    ],
  },
  {
    length: 66,
    number: 2203,
    errors: [
      'the title is 66 characters, and a squash merge adds " (#2203)", which makes 74; keep the title to 64 or fewer',
    ],
  },
  { length: 66, number: 12, errors: [] },
  {
    length: 67,
    number: 12,
    errors: [
      'the title is 67 characters, and a squash merge adds " (#12)", which makes 73; keep the title to 66 or fewer',
    ],
  },
  { length: 63, number: 12_345, errors: [] },
  {
    length: 64,
    number: 12_345,
    errors: [
      'the title is 64 characters, and a squash merge adds " (#12345)", which makes 73; keep the title to 63 or fewer',
    ],
  },
  { length: 64, number: undefined, errors: [] },
  {
    length: 65,
    number: undefined,
    errors: [
      'the title is 65 characters, and a squash merge adds " (#<number>)" for the PR\'s number, which takes 8 characters when the number has 4 digits and makes 73; keep the title to 64 or fewer',
    ],
  },
  {
    length: 72,
    number: 2203,
    errors: [
      'the title is 72 characters, and a squash merge adds " (#2203)", which makes 80; keep the title to 64 or fewer',
    ],
  },
  { length: 73, number: 2203, errors: [] },
  { length: 73, number: undefined, errors: [] },
])('it gives $errors.length errors for a $length-character title and the number $number', (row) => {
  expect(collectTitleLengthErrors(`fix: ${'a'.repeat(row.length - 5)}`, row.number)).toStrictEqual(
    row.errors,
  );
});

test('it counts a non-ASCII character once', () => {
  expect(collectTitleLengthErrors(`fix: ${'é'.repeat(59)}`, 2203)).toStrictEqual([]);
});
