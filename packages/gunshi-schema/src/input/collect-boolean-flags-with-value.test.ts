import { expect, test } from 'bun:test';
import { parseArgs } from 'gunshi';
import { collectBooleanFlagsWithValue } from './collect-boolean-flags-with-value.ts';

test.each([
  {
    argv: ['restock', '--dry-run=false'],
    flags: [{ name: 'dryRun', rawName: '--dry-run', value: 'joined', text: 'false' }],
  },
  {
    argv: ['restock', '--dry-run=maybe'],
    flags: [{ name: 'dryRun', rawName: '--dry-run', value: 'joined', text: 'maybe' }],
  },
  {
    argv: ['restock', '--no-dry-run=true'],
    flags: [{ name: 'dryRun', rawName: '--no-dry-run', value: 'joined', text: 'true' }],
  },
  {
    argv: ['restock', '-d=false'],
    flags: [{ name: 'dryRun', rawName: '-d', value: 'joined', text: 'false' }],
  },
  { argv: ['restock', '-d'], flags: [] },
  { argv: ['restock', '--dry-run'], flags: [] },
  { argv: ['restock', '--no-dry-run'], flags: [] },
  { argv: ['restock', '--dry-run', 'false'], flags: [] },
  { argv: ['restock', '--shelf=aisle-4'], flags: [] },
])('it collects each use of a boolean flag with a value in $argv', (row) => {
  const flags = collectBooleanFlagsWithValue(parseArgs([...row.argv]), {
    dryRun: { type: 'boolean', negatable: true, short: 'd' },
    shelf: { type: 'string' },
  });

  expect(flags).toStrictEqual(row.flags);
});
