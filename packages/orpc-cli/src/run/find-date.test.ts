import { expect, test } from 'bun:test';
import { findDate } from './find-date.ts';

test.each([
  { text: '2026-03-14T12:00:00Z', expected: '2026-03-14T12:00:00.000Z' },
  { text: '2026-03-14T12:00:00.250Z', expected: '2026-03-14T12:00:00.250Z' },
  { text: '2026-03-14T14:00+02:00', expected: '2026-03-14T12:00:00.000Z' },
  { text: '2026-03-14', expected: '2026-03-14T00:00:00.000Z' },
  { text: '0000-02-29', expected: '0000-02-29T00:00:00.000Z' },
])('it reads $text', (row) => {
  expect(findDate(row.text)).toStrictEqual(new Date(row.expected));
});

test.each([
  { title: 'a word', text: 'tomorrow' },
  { title: 'a time with no offset', text: '2026-03-14T12:00:00' },
  { title: 'a day past the end of its month', text: '2026-02-30' },
  { title: 'a month past the end of the year', text: '2026-13-01' },
  { title: 'an hour past the end of the day', text: '2026-03-14T25:00:00Z' },
])('it finds no date in $title', (row) => {
  expect(findDate(row.text)).toBeUndefined();
});
