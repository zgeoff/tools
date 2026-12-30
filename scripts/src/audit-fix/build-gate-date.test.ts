import { expect, test } from 'bun:test';
import { buildGateDate } from './build-gate-date.ts';

test.each([
  ['late in a day', '2026-12-26T23:55:00.000Z', 604_800, '2027-01-03'],
  ['at midnight', '2026-12-26T00:00:00.000Z', 604_800, '2027-01-02'],
  ['as a date alone', '2026-12-26', 604_800, '2027-01-02'],
  ['with a gate of part of a day', '2026-12-28T10:00:00.000Z', 90_000, '2026-12-30'],
])(
  'it dates a release published %s on the first whole day past the gate',
  (_title, publishedAt, gateSeconds, date) => {
    expect(buildGateDate(publishedAt, gateSeconds)).toBe(date);
  },
);
