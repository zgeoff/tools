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
    readInput: (flags: GunshiFlags, argv: readonly string[]) => {
      const tokens = parseArgs([...argv]);
      const resolved = resolveArgs(flags.args, tokens);

      return readFlagInput(
        flags,
        {
          tokens,
          values: resolved.values,
          explicit: resolved.explicit,
          rest: resolved.rest,
          ...(resolved.error === undefined ? {} : { validationError: resolved.error }),
        },
        { readTextFile: (path) => Bun.file(path).text() },
      );
    },
  };
}

test('it takes the context of a command whose args are the built flags', () => {
  expectTypeOf<CommandContext<{ args: GunshiFlags['args'] }>>().toExtend<ParsedFlags>();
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

test('it returns one issue per value that gunshi refused, each with its flag', async () => {
  const ctx = setupTest();

  const flags = buildGunshiFlags({
    type: 'object',
    properties: {
      maxCount: { type: 'integer' },
      size: { type: 'string', enum: ['small', 'large'] },
    },
  });

  const input = await ctx.readInput(flags, ['--max-count', 'many', '--size', 'huge']);

  expect(input).toStrictEqual({
    kind: 'usage',
    message: 'The command line has 2 problems.',
    issues: [
      { flag: '--max-count', message: 'Give it a number, not `many`.' },
      { flag: '--size', message: 'Give it one of `small`, `large`, not `huge`.' },
    ],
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
    message: `--reason-file: Can't read the file ${path}.`,
    issues: [{ flag: '--reason-file', message: `Can't read the file ${path}.` }],
  });
});

test.each([
  {
    name: 'a flag and its file flag together',
    argv: ['aisle-4', '--reason', 'done', '--reason-file', 'reason.txt'],
    message: '--reason: Give it or --reason-file, not both.',
    issues: [{ flag: '--reason', message: 'Give it or --reason-file, not both.' }],
  },
  {
    name: 'a single-value flag given twice',
    argv: ['aisle-4', '--reason', 'stale', '--reason', 'done'],
    message: '--reason: Give it once. Only a flag that takes a list can repeat.',
    issues: [
      { flag: '--reason', message: 'Give it once. Only a flag that takes a list can repeat.' },
    ],
  },
  {
    name: 'a value given to a boolean flag',
    argv: ['aisle-4', '--force=false'],
    message:
      '--force: It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
    issues: [
      {
        flag: '--force',
        message:
          'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
      },
    ],
  },
  {
    name: 'a value given to a boolean flag, and a later flag with no value',
    argv: ['aisle-4', '--force=false', '--reason'],
    message: 'The command line has 2 problems.',
    issues: [
      { flag: '--reason', message: "Give it a value. Write `''` after it to pass an empty value." },
      {
        flag: '--force',
        message:
          'It takes no value. Write `--force` to turn it on, or `--no-force` to turn it off.',
      },
    ],
  },
  {
    name: 'a bad number given by the short name, and a good one by the long name',
    argv: ['aisle-4', '-m', 'many', '--max-count', '3'],
    message: 'The command line has 2 problems.',
    issues: [
      { flag: '--max-count', message: 'Give it once. Only a flag that takes a list can repeat.' },
      { flag: '-m', message: 'Give it a number, not `many`.' },
    ],
  },
  {
    name: 'a good number given by the long name, and a bad one joined to the short name',
    argv: ['aisle-4', '--max-count', '3', '-m=many'],
    message: 'The command line has 2 problems.',
    issues: [
      { flag: '-m', message: 'Give it once. Only a flag that takes a list can repeat.' },
      { flag: '-m', message: 'Give it a number, not `many`.' },
    ],
  },
  {
    name: 'the same bad number given by the short name and by the long name',
    argv: ['aisle-4', '-m', 'many', '--max-count', 'many'],
    message: 'The command line has 3 problems.',
    issues: [
      { flag: '--max-count', message: 'Give it once. Only a flag that takes a list can repeat.' },
      { flag: '-m', message: 'Give it a number, not `many`.' },
      { flag: '--max-count', message: 'Give it a number, not `many`.' },
    ],
  },
  {
    name: 'a bad choice given by the short name, and a good one by the long name',
    argv: ['aisle-4', '-s', 'huge', '--size', 'large'],
    message: 'The command line has 2 problems.',
    issues: [
      { flag: '--size', message: 'Give it once. Only a flag that takes a list can repeat.' },
      { flag: '-s', message: 'Give it one of `small`, `large`, not `huge`.' },
    ],
  },
  {
    name: 'a flag of choices with no value',
    argv: ['aisle-4', '--size'],
    message: '--size: Give it one of `small`, `large`.',
    issues: [{ flag: '--size', message: 'Give it one of `small`, `large`.' }],
  },
  {
    name: 'a flag given by its short name with no value',
    argv: ['aisle-4', '-r'],
    message: "-r: Give it a value. Write `''` after it to pass an empty value.",
    issues: [
      { flag: '-r', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a flag with no value',
    argv: ['aisle-4', '--reason'],
    message: "--reason: Give it a value. Write `''` after it to pass an empty value.",
    issues: [
      { flag: '--reason', message: "Give it a value. Write `''` after it to pass an empty value." },
    ],
  },
  {
    name: 'a flag and its file flag together, both with no value',
    argv: ['aisle-4', '--reason-file', '--reason'],
    message: 'The command line has 3 problems.',
    issues: [
      { flag: '--reason-file', message: 'Give it a value.' },
      { flag: '--reason', message: "Give it a value. Write `''` after it to pass an empty value." },
      { flag: '--reason', message: 'Give it or --reason-file, not both.' },
    ],
  },
  {
    name: 'a missing positional',
    argv: ['--force'],
    message: '<shelf>: Give this positional argument, as a word with no flag.',
    issues: [
      { positional: 'shelf', message: 'Give this positional argument, as a word with no flag.' },
    ],
  },
  {
    name: 'a word no positional takes',
    argv: ['aisle-4', 'aisle-5'],
    message: 'The command takes no argument `aisle-5`.',
    issues: [{ message: 'The command takes no argument `aisle-5`.' }],
  },
  {
    name: 'a word after `--` that no positional takes',
    argv: ['aisle-4', '--', '-aisle-5'],
    message: 'The command takes no argument `-aisle-5`.',
    issues: [{ message: 'The command takes no argument `-aisle-5`.' }],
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
        maxCount: { type: 'integer' },
        size: { type: 'string', enum: ['small', 'large'] },
      },
      required: ['shelf'],
    },
    {
      positionals: ['shelf'],
      flags: {
        reason: { short: 'r', fromFile: true },
        maxCount: { short: 'm' },
        size: { short: 's' },
      },
    },
  );

  const input = await ctx.readInput(flags, row.argv);

  expect(input).toStrictEqual({ kind: 'usage', message: row.message, issues: row.issues });
});

test.each([
  { name: 'a flag of strings', argv: ['--tags', '[]'], input: { tags: [] } },
  { name: 'a flag of strings, joined to it', argv: ['--tags=[]'], input: { tags: [] } },
  { name: 'a short flag', argv: ['-t', '[]'], input: { tags: [] } },
  { name: 'a short flag, joined to it', argv: ['-t[]'], input: { tags: [] } },
  { name: 'a flag of numbers', argv: ['--counts', '[]'], input: { counts: [] } },
  { name: 'a flag of choices', argv: ['--sizes', '[]'], input: { sizes: [] } },
])('it reads a lone `[]` as an empty list for $name', async (row) => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      type: 'object',
      properties: {
        tags: { type: 'array', items: { type: 'string' } },
        counts: { type: 'array', items: { type: 'integer' } },
        sizes: { type: 'array', items: { type: 'string', enum: ['small', 'large'] } },
      },
    },
    { flags: { tags: { short: 't' } } },
  );

  const input = await ctx.readInput(flags, row.argv);

  expect(input).toStrictEqual({ kind: 'ok', input: row.input });
});

test.each([
  {
    name: '`[]` after another string',
    argv: ['--tags', 'ripe', '--tags', '[]'],
    input: { tags: ['ripe', '[]'] },
  },
  {
    name: '`[]` given twice',
    argv: ['--tags', '[]', '--tags', '[]'],
    input: { tags: ['[]', '[]'] },
  },
  { name: 'brackets around a space', argv: ['--tags', '[ ]'], input: { tags: ['[ ]'] } },
  { name: 'a lone empty string', argv: ['--tags', ''], input: { tags: [''] } },
  { name: 'a `[]` that is a choice', argv: ['--pairs', '[]'], input: { pairs: ['[]'] } },
  { name: 'a `[]` given to a string flag', argv: ['--title', '[]'], input: { title: '[]' } },
  { name: 'a positional `[]`', argv: ['[]'], input: { words: ['[]'] } },
  { name: 'a `[]` after `--`', argv: ['--', '[]'], input: { words: ['[]'] } },
  {
    name: 'a choice with an equals sign, joined to its short flag beside another choice',
    argv: ['--marks', '()', '-m[=]'],
    input: { marks: ['()', '[=]'] },
  },
  {
    name: 'each number of a list',
    argv: ['--counts', '3', '--counts', '1.5'],
    input: { counts: [3, 1.5] },
  },
])('it keeps $name as typed', async (row) => {
  const ctx = setupTest();

  const flags = buildGunshiFlags(
    {
      type: 'object',
      properties: {
        title: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        counts: { type: 'array', items: { type: 'number' } },
        marks: { type: 'array', items: { type: 'string', enum: ['()', '[=]'] } },
        pairs: { type: 'array', items: { type: 'string', enum: ['[]', '()'] } },
        words: { type: 'array', items: { type: 'string' } },
      },
    },
    { positionals: ['words'], flags: { marks: { short: 'm' } } },
  );

  const input = await ctx.readInput(flags, row.argv);

  expect(input).toStrictEqual({ kind: 'ok', input: row.input });
});

test.each([
  {
    name: 'an empty list beside a number',
    argv: ['--counts', '[]', '--counts', '3'],
    flag: '--counts',
    message: "Give `'[]'` alone. It stands for an empty list.",
  },
  {
    name: 'an empty list beside a choice',
    argv: ['--sizes', 'small', '--sizes', '[]'],
    flag: '--sizes',
    message: "Give `'[]'` alone. It stands for an empty list.",
  },
  {
    name: 'text in a list of numbers',
    argv: ['--counts', 'many'],
    flag: '--counts',
    message: 'Give it a number, not `many`.',
  },
  {
    name: 'an empty word in a list of numbers',
    argv: ['--counts', ''],
    flag: '--counts',
    message: 'Give it a number, not ``.',
  },
  {
    name: 'a word that is no choice of a list',
    argv: ['--sizes', 'huge'],
    flag: '--sizes',
    message: "Give it one of `small`, `large`, `'[]'`, not `huge`.",
  },
])('it refuses $name', async (row) => {
  const ctx = setupTest();

  const flags = buildGunshiFlags({
    type: 'object',
    properties: {
      counts: { type: 'array', items: { type: 'integer' } },
      sizes: { type: 'array', items: { type: 'string', enum: ['small', 'large'] } },
    },
  });

  const input = await ctx.readInput(flags, row.argv);

  expect(input).toStrictEqual({
    kind: 'usage',
    message: `${row.flag}: ${row.message}`,
    issues: [{ flag: row.flag, message: row.message }],
  });
});

test.each([
  { name: 'a line feed', end: '\n' },
  { name: 'a carriage return and a line feed', end: '\r\n' },
  { name: 'a vertical tab', end: '\v' },
  { name: 'a form feed', end: '\f' },
  { name: 'a next-line character', end: '\u0085' },
  { name: 'a line separator', end: '\u2028' },
  { name: 'a paragraph separator', end: '\u2029' },
])('it returns a one-line message for a refused value that holds $name', async (row) => {
  const ctx = setupTest();

  const flags = buildGunshiFlags({
    type: 'object',
    properties: { maxCount: { type: 'integer' } },
  });

  const input = await ctx.readInput(flags, ['--max-count', `three${row.end}  or four`]);

  expect(input).toStrictEqual({
    kind: 'usage',
    message: '--max-count: Give it a number, not `three or four`.',
    issues: [
      { flag: '--max-count', message: `Give it a number, not \`three${row.end}  or four\`.` },
    ],
  });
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

test('it reads one close call, given the input schema that zod gives for a close command', async () => {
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

  expect(input).toStrictEqual({
    kind: 'ok',
    input: { item: 'i-12', reason: 'Shipped in the spring sale.' },
  });
});

test('it reads one edit call, given the input schema that zod gives for an edit command', async () => {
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

  expect(input).toStrictEqual({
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
  });
});

test('it reads one note call, given the input schema that zod gives for a note command', async () => {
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

  expect(input).toStrictEqual({
    kind: 'ok',
    input: { item: 'i-12', text: 'The gate sticks in the rain.' },
  });
});
