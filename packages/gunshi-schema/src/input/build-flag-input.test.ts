import { expect, test } from 'bun:test';
import { buildGunshiFlags } from '../flags/build-gunshi-flags.ts';
import { buildFlagInput } from './build-flag-input.ts';

test('it keys each value the caller gave by its field, and leaves the others out', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        shelfName: { type: 'string' },
        dryRun: { type: 'boolean' },
        maxCount: { type: 'number' },
      },
      required: ['shelfName', 'maxCount'],
    },
    { positionals: ['shelfName'] },
  );

  const input = buildFlagInput(flags, { 'shelf-name': 'aisle-4', 'dry-run': false }, new Map());

  expect(input).toStrictEqual({ kind: 'ok', input: { shelfName: 'aisle-4', dryRun: false } });
});

test.each([
  { name: 'one trailing newline', text: 'Sold out.\n', value: 'Sold out.' },
  { name: 'one trailing CRLF', text: 'Sold out.\r\n', value: 'Sold out.' },
  { name: 'only the last of two trailing newlines', text: 'Sold out.\n\n', value: 'Sold out.\n' },
  { name: 'no newline inside the text', text: ' Sold\nout. ', value: ' Sold\nout. ' },
  { name: 'nothing from an empty file', text: '', value: '' },
])('it drops $name from the text of a file', (row) => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { reason: { type: 'string' } },
    },
    { flags: { reason: { fromFile: true } } },
  );

  const input = buildFlagInput(
    flags,
    { 'reason-file': 'reason.txt' },
    new Map([['reason', row.text]]),
  );

  expect(input).toStrictEqual({ kind: 'ok', input: { reason: row.value } });
});

test('it reads the text of a file for a JSON-text flag as JSON', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { address: { type: 'object' } },
    },
    { flags: { address: { fromFile: true } } },
  );

  const input = buildFlagInput(
    flags,
    { 'address-file': 'address.json' },
    new Map([['address', '{"city":"Porto"}\n']]),
  );

  expect(input).toStrictEqual({ kind: 'ok', input: { address: { city: 'Porto' } } });
});

test('it returns a usage failure for a file that holds no JSON, given to a JSON-text flag', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { address: { type: 'object' } },
    },
    { flags: { address: { fromFile: true } } },
  );

  const input = buildFlagInput(
    flags,
    { 'address-file': 'address.json' },
    new Map([['address', '{city']]),
  );

  expect(input).toStrictEqual({
    kind: 'usage',
    message: '--address-file: The file holds no JSON.',
    issues: [{ flag: '--address-file', message: 'The file holds no JSON.' }],
  });
});

test.each([
  {
    name: 'a required positional',
    positionals: ['shelf'],
    raw: {},
    positional: 'shelf',
  },
  {
    name: 'a required list positional',
    positionals: ['shelf', 'sizes'],
    raw: { shelf: 'aisle-4' },
    positional: 'sizes',
  },
] as const)('it returns a usage failure that names $positional for $name with no word', (row) => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        shelf: { type: 'string' },
        sizes: { type: 'array', items: { type: 'number' } },
      },
      required: ['shelf', 'sizes'],
    },
    { positionals: row.positionals },
  );

  expect(buildFlagInput(flags, row.raw, new Map())).toStrictEqual({
    kind: 'usage',
    message: `<${row.positional}>: Give this positional argument, as a word with no flag.`,
    issues: [
      {
        positional: row.positional,
        message: 'Give this positional argument, as a word with no flag.',
      },
    ],
  });
});

test('it leaves out an optional positional and a required flag that the caller did not give', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { shelf: { type: 'string' }, reason: { type: 'string' } },
      required: ['reason'],
    },
    { positionals: ['shelf'] },
  );

  expect(buildFlagInput(flags, {}, new Map())).toStrictEqual({ kind: 'ok', input: {} });
});
