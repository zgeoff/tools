import { expect, test } from 'bun:test';
import { findValuedBuiltInFlag } from './find-valued-built-in-flag.ts';

test.each([
  { argv: ['--help=false'], flag: 'help' },
  { argv: ['book', '--version=false'], flag: 'version' },
  { argv: ['book', 'add', '-h=false', '--title', 'Dune'], flag: 'help' },
  { argv: ['-v=false'], flag: 'version' },
])('it finds the flag $flag in the words $argv', (row) => {
  expect(findValuedBuiltInFlag(row.argv)).toBe(row.flag);
});

test.each([
  { argv: [] },
  { argv: ['book', 'add', '--help'] },
  { argv: ['book', 'add', '--helper=false'] },
  { argv: ['book', 'lend-out', 'b-7', '--', '--help=false'] },
])('it finds no flag in the words $argv', (row) => {
  expect(findValuedBuiltInFlag(row.argv)).toBeUndefined();
});
