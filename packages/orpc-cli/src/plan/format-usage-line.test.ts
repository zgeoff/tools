import { expect, test } from 'bun:test';
import { oc } from '@orpc/contract';
import { buildGunshiFlags } from '@zgeoff/gunshi-schema';
import type { ArgSchema } from 'gunshi';
import { formatUsageLine } from './format-usage-line.ts';

test.each([
  {
    shape: 'a required and an optional positional',
    options: { positionals: ['book', 'member'] },
    properties: { book: { type: 'string' }, member: { type: 'string' } },
    required: ['book'],
    usage: 'library book lend <book> [<member>]',
  },
  {
    shape: 'two positionals in the order of the override, against the order of the input',
    options: { positionals: ['member', 'book'] },
    properties: { book: { type: 'string' }, member: { type: 'string' } },
    required: ['book', 'member'],
    usage: 'library book lend <member> <book>',
  },
  {
    shape: 'a list positional',
    options: { positionals: ['books'] },
    properties: { books: { type: 'array', items: { type: 'string' } } },
    required: ['books'],
    usage: 'library book lend <books>...',
  },
  {
    shape: 'a required and an optional flag',
    options: {},
    properties: { book: { type: 'string' }, days: { type: 'integer' } },
    required: ['book'],
    usage: 'library book lend --book <string> [--days <integer>]',
  },
  {
    shape: 'a required flag that a file can give',
    options: { flags: { note: { fromFile: true as const } } },
    properties: { note: { type: 'string' } },
    required: ['note'],
    usage: 'library book lend (--note <string> | --note-file <path>)',
  },
  {
    shape: 'a boolean, a repeated flag, an enum and a JSON flag',
    options: {},
    properties: {
      signed: { type: 'boolean' },
      tags: { type: 'array', items: { type: 'string' } },
      format: { type: 'string', enum: ['hardback', 'paperback'] },
      authors: { type: 'array', items: { type: 'object' } },
    },
    required: [],
    usage:
      'library book lend [--signed | --no-signed] [--tags <string>]... [--format <hardback|paperback>] [--authors <json>]',
  },
])('it formats $shape of a generated command', (row) => {
  const line = formatUsageLine('library', {
    kind: 'generated',
    words: ['book', 'lend'],
    path: ['book', 'lend'],
    procedure: oc,
    description: undefined,
    inputKind: 'object',
    inputSchema: undefined,
    flags: buildGunshiFlags(
      { type: 'object', properties: row.properties, required: row.required },
      row.options,
    ),
    override: undefined,
  });

  expect(line).toBe(row.usage);
});

test('it shows --input and --input-file for an input that is no object', () => {
  const line = formatUsageLine('library', {
    kind: 'generated',
    words: ['shelf', 'count'],
    path: ['shelf', 'count'],
    procedure: oc,
    description: undefined,
    inputKind: 'value',
    inputSchema: undefined,
    flags: buildGunshiFlags({}),
    override: undefined,
  });

  expect(line).toBe('library shelf count (--input <json> | --input-file <path>)');
});

test.each<{ shape: string; args: Record<string, ArgSchema>; usage: string }>([
  { shape: 'no argument', args: {}, usage: 'library login' },
  {
    shape: 'a required, an optional and a list positional',
    args: {
      card: { type: 'positional' },
      desk: { type: 'positional', required: false },
      notes: { type: 'positional', multiple: true },
    },
    usage: 'library login <card> [<desk>] [<notes>...]',
  },
  {
    shape: 'a flag that gunshi takes in kebab case',
    args: { dryRun: { type: 'boolean', toKebab: true } },
    usage: 'library login [--dry-run]',
  },
  {
    shape: 'a boolean, a required, an enum and a repeated flag',
    args: {
      force: { type: 'boolean' },
      card: { type: 'string', required: true },
      desk: { type: 'enum', choices: ['north', 'south'] },
      tag: { type: 'string', multiple: true },
    },
    usage: 'library login [--force] --card <string> [--desk <north|south>] [--tag <string>]...',
  },
])('it formats $shape of an extra command', (row) => {
  const line = formatUsageLine('library', {
    kind: 'extra',
    words: ['login'],
    command: {
      description: 'Saves a library card.',
      args: row.args,
      run: () => Promise.resolve({ kind: 'ok', output: null }),
    },
  });

  expect(line).toBe(row.usage);
});
