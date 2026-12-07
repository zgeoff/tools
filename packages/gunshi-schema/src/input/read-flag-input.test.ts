import { expect, expectTypeOf, test } from 'bun:test';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { parseArgs, resolveArgs } from 'gunshi';
import type { CommandContext } from 'gunshi';
import { buildGunshiFlags } from '../flags/build-gunshi-flags.ts';
import type { GunshiFlags, ParsedFlags } from '../types.ts';
import { readFlagInput } from './read-flag-input.ts';

function setupTest() {
  const folder = createTempDir('gunshi-schema').path;

  return {
    folder,
    readInput: async (flags: GunshiFlags, argv: readonly string[]) => {
      const tokens = parseArgs([...argv]);

      return await readFlagInput(
        flags,
        { ...resolveArgs(flags.args, tokens), tokens },
        { readTextFile: async (path) => await Bun.file(path).text() },
      );
    },
  };
}

test('it takes the parsed parts of any gunshi command context', () => {
  expectTypeOf<
    Pick<CommandContext, 'tokens' | 'values' | 'explicit' | 'rest'>
  >().toExtend<ParsedFlags>();
});

test('it reads the flags, words and negated flags that the caller gave as the input', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        shelfName: { type: 'string' },
        maxCount: { default: 1, type: 'integer' },
        dryRun: { type: 'boolean' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['shelfName'],
    },
    { positionals: ['shelfName'], flags: { tags: { short: 't' } } },
  );

  const input = await ctx.readInput(flags, ['aisle-4', '--no-dry-run', '-t', 'ripe', '-t', '']);

  expect(input).toStrictEqual({
    kind: 'ok',
    input: { shelfName: 'aisle-4', dryRun: false, tags: ['ripe', ''] },
  });
});

test('it reads the text of the file given to a file flag, less one trailing newline', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { reason: { type: 'string' } },
      required: ['reason'],
    },
    { flags: { reason: { short: 'r', fromFile: true } } },
  );

  const path = join(ctx.folder, 'reason.txt');

  await Bun.write(path, 'Sold out.\nBack in May.\n\n');

  const input = await ctx.readInput(flags, ['--reason-file', path]);

  expect(input).toStrictEqual({ kind: 'ok', input: { reason: 'Sold out.\nBack in May.\n' } });
});

test('it returns a usage failure that names the path of a file it cannot read', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { reason: { type: 'string' } },
    },
    { flags: { reason: { fromFile: true } } },
  );

  const path = join(ctx.folder, 'missing.txt');

  const input = await ctx.readInput(flags, ['--reason-file', path]);

  expect(input).toStrictEqual({
    kind: 'usage',
    message: `Can't read the file ${path}, given to --reason-file.`,
  });
});

test.each([
  {
    name: 'a flag and its file flag together',
    argv: ['aisle-4', '--reason', 'done', '--reason-file', 'reason.txt'],
    message: 'Give --reason or --reason-file, not both.',
  },
  {
    name: 'a single-value flag given twice',
    argv: ['aisle-4', '--reason', 'stale', '--reason', 'done'],
    message: 'Give --reason once. Only a flag that takes a list can repeat.',
  },
  {
    name: 'a value given to a boolean flag',
    argv: ['aisle-4', '--force=false'],
    message:
      '--force takes no value. Write the flag alone to turn it on, or `--no-<flag>` to turn it off.',
  },
  {
    name: 'a flag with no value',
    argv: ['aisle-4', '--reason'],
    message: "Give a value after --reason. Write `''` after a flag to pass an empty value.",
  },
  { name: 'a missing positional', argv: ['--force'], message: 'Give the argument <shelf>.' },
  {
    name: 'a word no positional takes',
    argv: ['aisle-4', 'aisle-5'],
    message: 'The command takes no argument `aisle-5`.',
  },
  {
    name: 'a word after `--` that no positional takes',
    argv: ['aisle-4', '--', '-aisle-5'],
    message: 'The command takes no argument `-aisle-5`.',
  },
])('it returns a usage failure for $name', async (row) => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        shelf: { type: 'string' },
        reason: { type: 'string' },
        force: { type: 'boolean' },
      },
      required: ['shelf'],
    },
    { positionals: ['shelf'], flags: { reason: { fromFile: true } } },
  );

  const input = await ctx.readInput(flags, row.argv);

  expect(input).toStrictEqual({ kind: 'usage', message: row.message });
});

test('it gives a word that starts with `-` to a positional only after `--`', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        degrees: { type: 'number' },
        notes: { type: 'array', items: { type: 'string' } },
      },
      required: ['degrees'],
    },
    { positionals: ['degrees', 'notes'] },
  );

  const input = await ctx.readInput(flags, ['--', '-15', '', '-frost']);

  expect(input).toStrictEqual({ kind: 'ok', input: { degrees: -15, notes: ['', '-frost'] } });
});

test('it maps the input schema that zod gives for a close command, and reads one call', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        item: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          description: 'The item ID, such as i-12.',
        },
        reason: {
          type: 'string',
          minLength: 1,
          maxLength: 500,
          description: 'Why, in one sentence. It is stored with the change.',
        },
        of: {
          description: 'The item that this one duplicates.',
          type: 'string',
          minLength: 1,
          maxLength: 64,
        },
      },
      required: ['item', 'reason'],
    },
    { positionals: ['item'], flags: { reason: { short: 'r', fromFile: true } } },
  );

  const input = await ctx.readInput(flags, ['i-12', '-r', 'Shipped in the spring sale.']);

  expect([flags.fields, Object.keys(flags.args).slice(0, -1), input]).toStrictEqual([
    [
      {
        field: 'item',
        flag: 'item',
        type: 'string',
        fromFile: false,
        repeated: false,
        required: true,
        positional: true,
        description: 'The item ID, such as i-12.',
      },
      {
        field: 'reason',
        flag: 'reason',
        type: 'string',
        short: 'r',
        fromFile: true,
        repeated: false,
        required: true,
        positional: false,
        description: 'Why, in one sentence. It is stored with the change.',
      },
      {
        field: 'of',
        flag: 'of',
        type: 'string',
        fromFile: false,
        repeated: false,
        required: false,
        positional: false,
        description: 'The item that this one duplicates.',
      },
    ],
    ['reason', 'reason-file', 'of', 'item'],
    { kind: 'ok', input: { item: 'i-12', reason: 'Shipped in the spring sale.' } },
  ]);
});

test('it maps the input schema that zod gives for an edit command, and reads one call', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        item: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          description: 'The item ID, such as i-12.',
        },
        title: { type: 'string', minLength: 1, maxLength: 200 },
        outcome: { type: 'string', minLength: 1, maxLength: 4000 },
        body: { description: 'The whole new body.', type: 'string', maxLength: 40_000 },
        acceptance: {
          maxItems: 30,
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: {
                description: 'The ID of an existing criterion to keep.',
                type: 'string',
                minLength: 1,
                maxLength: 64,
              },
              text: { type: 'string', minLength: 1, maxLength: 1000 },
              tags: {
                description: 'The whole new tag list; left out, a kept criterion keeps its tags.',
                maxItems: 10,
                type: 'array',
                items: { type: 'string', minLength: 1, maxLength: 50 },
              },
            },
            required: ['text'],
          },
        },
        designMode: { type: 'string', enum: ['agent', 'attended'] },
        security: {
          description: 'true sets the security mark; false clears it.',
          type: 'boolean',
        },
        labels: {
          description: 'The whole new list of labels.',
          maxItems: 20,
          type: 'array',
          items: { type: 'string', minLength: 1, maxLength: 50 },
        },
      },
      required: ['item'],
    },
    { positionals: ['item'], flags: { body: { fromFile: true } } },
  );

  const input = await ctx.readInput(flags, [
    'i-12',
    '--labels',
    'garden',
    '--labels',
    'spring',
    '--acceptance',
    '[{"text":"The gate closes."},{"id":"c-2","text":"The path is swept.","tags":["yard"]}]',
    '--design-mode',
    'attended',
    '--no-security',
  ]);

  expect([
    flags.fields.map((field) => [field.field, field.flag, field.type, field.repeated]),
    flags.fields.filter((field) => field.positional).map((field) => field.field),
    flags.args,
    input,
  ]).toStrictEqual([
    [
      ['item', 'item', 'string', false],
      ['title', 'title', 'string', false],
      ['outcome', 'outcome', 'string', false],
      ['body', 'body', 'string', false],
      ['acceptance', 'acceptance', 'json', false],
      ['designMode', 'design-mode', 'string', false],
      ['security', 'security', 'boolean', false],
      ['labels', 'labels', 'string', true],
    ],
    ['item'],
    {
      title: { type: 'string' },
      outcome: { type: 'string' },
      body: { type: 'string', description: 'The whole new body.' },
      'body-file': { type: 'string', metavar: 'path', description: 'Read --body from this file' },
      acceptance: {
        type: 'custom',
        metavar: 'json',
        parse: expect.any(Function),
        description: 'JSON text',
      },
      'design-mode': { type: 'enum', choices: ['agent', 'attended'] },
      security: {
        type: 'boolean',
        negatable: true,
        description: 'true sets the security mark; false clears it.',
      },
      labels: { type: 'string', multiple: true, description: 'The whole new list of labels.' },
      item: {
        type: 'positional',
        required: false,
        parse: expect.any(Function),
        description: 'The item ID, such as i-12.',
      },
      'gunshi-schema-extra-words': {
        type: 'positional',
        required: false,
        multiple: true,
        hidden: true,
      },
    },
    {
      kind: 'ok',
      input: {
        item: 'i-12',
        labels: ['garden', 'spring'],
        acceptance: [
          { text: 'The gate closes.' },
          { id: 'c-2', text: 'The path is swept.', tags: ['yard'] },
        ],
        designMode: 'attended',
        security: false,
      },
    },
  ]);
});

test('it maps the input schema that zod gives for a note command, and reads one call', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        item: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          description: 'The item ID, such as i-12.',
        },
        text: { type: 'string', minLength: 1, maxLength: 8000 },
      },
      required: ['item', 'text'],
    },
    { positionals: ['item'], flags: { text: { fromFile: true } } },
  );

  const path = join(ctx.folder, 'note.md');

  await Bun.write(path, 'The gate sticks in the rain.\n');

  const input = await ctx.readInput(flags, ['i-12', '--text-file', path]);

  expect([flags.fields, Object.keys(flags.args).slice(0, -1), input]).toStrictEqual([
    [
      {
        field: 'item',
        flag: 'item',
        type: 'string',
        fromFile: false,
        repeated: false,
        required: true,
        positional: true,
        description: 'The item ID, such as i-12.',
      },
      {
        field: 'text',
        flag: 'text',
        type: 'string',
        fromFile: true,
        repeated: false,
        required: true,
        positional: false,
      },
    ],
    ['text', 'text-file', 'item'],
    { kind: 'ok', input: { item: 'i-12', text: 'The gate sticks in the rain.' } },
  ]);
});
