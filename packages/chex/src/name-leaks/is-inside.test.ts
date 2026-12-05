import { expect, test } from 'bun:test';
import { isInside } from './is-inside.ts';

test.each([
  { file: 'packages/kettle/src/boil.ts', where: 'packages/kettle', expected: true },
  { file: 'packages/kettle/src/boil.ts', where: 'packages/kettle/src/boil.ts', expected: true },
  { file: 'packages/kettles/src/boil.ts', where: 'packages/kettle', expected: false },
  { file: 'packages/kettle/src/boil.ts', where: '.', expected: true },
])('it finds $file inside $where is $expected', (row) => {
  expect(isInside(row.file, row.where)).toBe(row.expected);
});
