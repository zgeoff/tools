import { expect, test } from 'bun:test';
import { parseArgs } from 'gunshi';
import { collectRepeatedFlags } from './collect-repeated-flags.ts';

test.each([
  { argv: ['restock', '--shelf', 'aisle-4', '--shelf', 'aisle-5'], flags: ['--shelf'] },
  { argv: ['restock', '--shelf=aisle-4', '--shelf', 'aisle-5'], flags: ['--shelf'] },
  { argv: ['restock', '--shelf', 'a', '--shelf', 'b', '--shelf', 'c'], flags: ['--shelf'] },
  { argv: ['restock', '--max-count', '2', '--max-count', '3'], flags: ['--max-count'] },
  { argv: ['restock', '--dry-run', '--dry-run'], flags: ['--dry-run'] },
  { argv: ['restock', '--dry-run', '--no-dry-run'], flags: ['--dry-run'] },
  {
    argv: ['restock', '--max-count', '2', '--shelf', 'a', '--shelf', 'b', '--max-count', '3'],
    flags: ['--shelf', '--max-count'],
  },
  { argv: ['restock', '--shelf', 'aisle-4', '-s', 'aisle-5'], flags: ['--shelf'] },
  { argv: ['restock', '-s', 'aisle-4', '-s', 'aisle-5'], flags: ['--shelf'] },
  { argv: ['restock', '-s', 'aisle-4'], flags: [] },
  { argv: ['restock', '--bin', 'a', '--bin', 'b'], flags: [] },
  { argv: ['restock', '--shelf', 'aisle-4', '--max-count', '2'], flags: [] },
  { argv: ['restock', '--shelf', 'aisle-4', '--', '--shelf', 'aisle-5'], flags: [] },
])('it names $flags as the single-value flags given more than once in $argv', (row) => {
  const flags = collectRepeatedFlags(parseArgs([...row.argv]), {
    dryRun: { type: 'boolean', negatable: true },
    shelf: { type: 'string', short: 's' },
    maxCount: { type: 'number' },
    bin: { type: 'string', multiple: true },
  });

  expect(flags).toStrictEqual(row.flags);
});
