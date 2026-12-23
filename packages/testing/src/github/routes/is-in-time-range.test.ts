import { expect, test } from 'bun:test';
import { isInTimeRange } from './is-in-time-range.ts';

test.each([
  ['>=2026-05-02', true],
  ['>2026-05-02', false],
  ['<=2026-05-02', true],
  ['<2026-05-02', false],
  ['2026-05-02', true],
  ['2026-05-01..2026-05-02', true],
  ['*..2026-05-01', false],
  ['2026-05-03..*', false],
  ['>=2026-05-02T13:00:00Z', false],
])('it says whether noon on 2 May is in "%s"', (range, isIn) => {
  expect(isInTimeRange('2026-05-02T12:00:00Z', range)).toBe(isIn);
});
