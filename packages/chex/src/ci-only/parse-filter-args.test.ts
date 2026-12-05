import { expect, test } from 'bun:test';
import { parseFilterArgs } from './parse-filter-args.ts';

test.each([
  { args: [], expected: { filters: [], rest: [] } },
  { args: ['--filter', 'spout'], expected: { filters: ['spout'], rest: [] } },
  { args: ['--filter=spout', '--pretty'], expected: { filters: ['spout'], rest: ['--pretty'] } },
  { args: ['-F', 'spout', '-F=lid'], expected: { filters: ['spout', 'lid'], rest: [] } },
  { args: ['--noEmit', 'a.ts'], expected: { filters: [], rest: ['--noEmit', 'a.ts'] } },
  { args: ['--filter'], expected: null },
  { args: ['spout', '-F'], expected: null },
])('it splits the filters out of $args', (row) => {
  expect(parseFilterArgs(row.args)).toStrictEqual(row.expected);
});
