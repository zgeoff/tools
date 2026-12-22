import { expect, test } from 'bun:test';
import { parseArgs } from 'gunshi';
import { collectGivenFlags } from './collect-given-flags.ts';

test.each([
  {
    argv: ['--shelf', 'aisle-4', '--dry-run'],
    given: [
      { name: 'shelf', rawName: '--shelf', value: 'next', text: 'aisle-4' },
      { name: 'dryRun', rawName: '--dry-run', value: 'none' },
    ],
  },
  {
    argv: ['--shelf=aisle-4', '--no-dry-run'],
    given: [
      { name: 'shelf', rawName: '--shelf', value: 'joined', text: 'aisle-4' },
      { name: 'dryRun', rawName: '--no-dry-run', value: 'none' },
    ],
  },
  {
    argv: ['--shelf='],
    given: [{ name: 'shelf', rawName: '--shelf', value: 'joined', text: '' }],
  },
  {
    argv: ['--shelf', ''],
    given: [{ name: 'shelf', rawName: '--shelf', value: 'next', text: '' }],
  },
  { argv: ['--shelf'], given: [{ name: 'shelf', rawName: '--shelf', value: 'none' }] },
  {
    argv: ['-s', 'aisle-4'],
    given: [{ name: 'shelf', rawName: '-s', value: 'next', text: 'aisle-4' }],
  },
  {
    argv: ['-s=aisle-4'],
    given: [{ name: 'shelf', rawName: '-s', value: 'joined', text: 'aisle-4' }],
  },
  { argv: ['-sdd'], given: [{ name: 'shelf', rawName: '-s', value: 'joined', text: 'dd' }] },
  { argv: ['-sa=b'], given: [{ name: 'shelf', rawName: '-s', value: 'joined', text: 'a=b' }] },
  { argv: ['-sa-b'], given: [{ name: 'shelf', rawName: '-s', value: 'joined', text: 'a-b' }] },
  { argv: ['-s'], given: [{ name: 'shelf', rawName: '-s', value: 'none' }] },
  {
    argv: ['-d=false'],
    given: [{ name: 'dryRun', rawName: '-d', value: 'joined', text: 'false' }],
  },
  {
    argv: ['-ds', 'aisle-4'],
    given: [
      { name: 'dryRun', rawName: '-d', value: 'none' },
      { name: 'shelf', rawName: '-s', value: 'next', text: 'aisle-4' },
    ],
  },
  {
    argv: ['--dry-run', 'false'],
    given: [{ name: 'dryRun', rawName: '--dry-run', value: 'next', text: 'false' }],
  },
  { argv: ['--unknown', '-x', 'word'], given: [] },
  { argv: ['--', '--shelf', 'aisle-4', '-d'], given: [] },
])('it collects $given as the flags given in $argv', (row) => {
  const given = collectGivenFlags(parseArgs([...row.argv]), {
    dryRun: { type: 'boolean', negatable: true, short: 'd' },
    shelf: { type: 'string', short: 's' },
    word: { type: 'positional' },
  });

  expect(given).toStrictEqual(row.given);
});
