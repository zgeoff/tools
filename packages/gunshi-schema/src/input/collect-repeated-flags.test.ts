import { expect, test } from 'bun:test';
import { parseArgs } from 'gunshi';
import { collectRepeatedFlags } from './collect-repeated-flags.ts';

test.each([
  {
    argv: ['restock', '--shelf', 'aisle-4', '--shelf', 'aisle-5'],
    flags: [{ name: 'shelf', rawName: '--shelf', value: 'next', text: 'aisle-5' }],
  },
  {
    argv: ['restock', '--shelf=aisle-4', '--shelf', 'aisle-5'],
    flags: [{ name: 'shelf', rawName: '--shelf', value: 'next', text: 'aisle-5' }],
  },
  {
    argv: ['restock', '--shelf', 'a', '--shelf', 'b', '--shelf', 'c'],
    flags: [
      { name: 'shelf', rawName: '--shelf', value: 'next', text: 'b' },
      { name: 'shelf', rawName: '--shelf', value: 'next', text: 'c' },
    ],
  },
  {
    argv: ['restock', '--max-count', '2', '--max-count', '3'],
    flags: [{ name: 'maxCount', rawName: '--max-count', value: 'next', text: '3' }],
  },
  {
    argv: ['restock', '--dry-run', '--dry-run'],
    flags: [{ name: 'dryRun', rawName: '--dry-run', value: 'none' }],
  },
  {
    argv: ['restock', '--dry-run', '--no-dry-run'],
    flags: [{ name: 'dryRun', rawName: '--no-dry-run', value: 'none' }],
  },
  {
    argv: ['restock', '--max-count', '2', '--shelf', 'a', '--shelf', 'b', '--max-count', '3'],
    flags: [
      { name: 'shelf', rawName: '--shelf', value: 'next', text: 'b' },
      { name: 'maxCount', rawName: '--max-count', value: 'next', text: '3' },
    ],
  },
  {
    argv: ['restock', '--shelf', 'aisle-4', '-s', 'aisle-5'],
    flags: [{ name: 'shelf', rawName: '-s', value: 'next', text: 'aisle-5' }],
  },
  {
    argv: ['restock', '-s', 'aisle-4', '-s', 'aisle-5'],
    flags: [{ name: 'shelf', rawName: '-s', value: 'next', text: 'aisle-5' }],
  },
  { argv: ['restock', '-s', 'aisle-4'], flags: [] },
  { argv: ['restock', '--bin', 'a', '--bin', 'b'], flags: [] },
  { argv: ['restock', '--shelf', 'aisle-4', '--max-count', '2'], flags: [] },
  { argv: ['restock', '--shelf', 'aisle-4', '--', '--shelf', 'aisle-5'], flags: [] },
])('it collects each use after the first of a single-value flag in $argv', (row) => {
  const flags = collectRepeatedFlags(parseArgs([...row.argv]), {
    dryRun: { type: 'boolean', negatable: true },
    shelf: { type: 'string', short: 's' },
    maxCount: { type: 'number' },
    bin: { type: 'string', multiple: true },
  });

  expect(flags).toStrictEqual(row.flags);
});
