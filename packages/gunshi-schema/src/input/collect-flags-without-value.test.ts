import { expect, test } from 'bun:test';
import { parseArgs } from 'gunshi';
import { collectFlagsWithoutValue } from './collect-flags-without-value.ts';

test.each([
  {
    argv: ['label', 'shelf-a', '--label'],
    flags: [{ name: 'label', rawName: '--label', value: 'none' }],
  },
  {
    argv: ['label', '--label', '--loud'],
    flags: [{ name: 'label', rawName: '--label', value: 'none' }],
  },
  {
    argv: ['label', '--label', '--', 'pear'],
    flags: [{ name: 'label', rawName: '--label', value: 'none' }],
  },
  {
    argv: ['label', '--timeout-ms'],
    flags: [{ name: 'timeoutMs', rawName: '--timeout-ms', value: 'none' }],
  },
  { argv: ['label', '-l'], flags: [{ name: 'label', rawName: '-l', value: 'none' }] },
  {
    argv: ['label', '--label', '-l'],
    flags: [
      { name: 'label', rawName: '--label', value: 'none' },
      { name: 'label', rawName: '-l', value: 'none' },
    ],
  },
  { argv: ['label', '-l', 'ripe'], flags: [] },
  { argv: ['label', '--label', ''], flags: [] },
  { argv: ['label', '--label='], flags: [] },
  { argv: ['label', '--label', 'ripe'], flags: [] },
  { argv: ['label', '--loud'], flags: [] },
  { argv: ['label', '--no-loud'], flags: [] },
])('it collects each use of a value flag with no value in $argv', (row) => {
  const flags = collectFlagsWithoutValue(parseArgs([...row.argv]), {
    label: { type: 'string', short: 'l' },
    timeoutMs: { type: 'number' },
    loud: { type: 'boolean', negatable: true },
  });

  expect(flags).toStrictEqual(row.flags);
});
