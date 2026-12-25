import { expect, test } from 'bun:test';
import { parseArgs, resolveArgs } from 'gunshi';
import { extraWordsArg } from '../constants.ts';
import { buildGunshiFlags } from './build-gunshi-flags.ts';

test('it maps each scalar, list and enum field to the gunshi flag of its type', () => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      sku: { type: 'string', description: 'The product to seed' },
      count: { type: 'integer', minimum: -9_007_199_254_740_991, maximum: 9_007_199_254_740_991 },
      price: { type: 'number' },
      dryRun: { default: true, type: 'boolean' },
      tags: { type: 'array', items: { type: 'string' } },
      sizes: { type: 'array', items: { type: 'number' } },
      colour: { type: 'string', enum: ['red', 'blue'] },
    },
    required: ['sku', 'count', 'price', 'tags', 'sizes', 'colour'],
    additionalProperties: false,
  });

  expect(flags.args).toStrictEqual({
    sku: { type: 'string', description: 'The product to seed' },
    count: { type: 'number' },
    price: { type: 'number' },
    'dry-run': { type: 'boolean', negatable: true },
    tags: { type: 'string', multiple: true },
    sizes: { type: 'number', multiple: true, parse: expect.any(Function) },
    colour: { type: 'enum', choices: ['red', 'blue'] },
    [extraWordsArg]: { type: 'positional', required: false, multiple: true, hidden: true },
  });
});

test('it describes each field with its flag, type, choices and whether the input requires it', () => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      sku: { type: 'string', description: 'The product to seed' },
      count: { type: 'integer' },
      dryRun: { default: true, type: 'boolean' },
      sizes: { type: 'array', items: { type: 'number' } },
      rating: { type: 'number', enum: [1, 2, 3] },
      colour: { type: 'string', enum: ['red', 'blue'] },
      address: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
    },
    required: ['sku', 'count', 'sizes'],
  });

  expect(flags.fields).toStrictEqual([
    {
      field: 'sku',
      flag: 'sku',
      type: 'string',
      fromFile: false,
      repeated: false,
      required: true,
      positional: false,
      description: 'The product to seed',
    },
    {
      field: 'count',
      flag: 'count',
      type: 'integer',
      fromFile: false,
      repeated: false,
      required: true,
      positional: false,
    },
    {
      field: 'dryRun',
      flag: 'dry-run',
      type: 'boolean',
      fromFile: false,
      repeated: false,
      required: false,
      positional: false,
    },
    {
      field: 'sizes',
      flag: 'sizes',
      type: 'number',
      fromFile: false,
      repeated: true,
      required: true,
      positional: false,
    },
    {
      field: 'rating',
      flag: 'rating',
      type: 'number',
      choices: [1, 2, 3],
      fromFile: false,
      repeated: false,
      required: false,
      positional: false,
    },
    {
      field: 'colour',
      flag: 'colour',
      type: 'string',
      choices: ['red', 'blue'],
      fromFile: false,
      repeated: false,
      required: false,
      positional: false,
    },
    {
      field: 'address',
      flag: 'address',
      type: 'json',
      fromFile: false,
      repeated: false,
      required: false,
      positional: false,
    },
  ]);
});

test('it maps the fields of an `allOf` to flags', () => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    allOf: [
      { type: 'object', properties: { shelf: { type: 'string' } }, required: ['shelf'] },
      { type: 'object', properties: { loud: { type: 'boolean' } } },
    ],
  });

  expect(flags.args).toStrictEqual({
    shelf: { type: 'string' },
    loud: { type: 'boolean', negatable: true },
    [extraWordsArg]: { type: 'positional', required: false, multiple: true, hidden: true },
  });
});

test.each([
  { name: 'an empty string flag', argv: ['--label', ''], values: { label: '' } },
  { name: 'a value with spaces', argv: ['--label', ' shelf a '], values: { label: ' shelf a ' } },
  {
    name: 'an empty list item',
    argv: ['--tags', 'ripe', '--tags', ''],
    values: { tags: ['ripe', ''] },
  },
  { name: 'an empty enum choice', argv: ['--order', ''], values: { order: '' } },
])('it keeps $name as typed when gunshi parses it', (row) => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      label: { default: 'sample', type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
      order: { default: 'price', type: 'string', enum: ['', 'price'] },
    },
    required: ['tags'],
    additionalProperties: false,
  });

  const parsed = resolveArgs(flags.args, parseArgs([...row.argv]));
  const actual: unknown = [parsed.values, parsed.error];

  expect(actual).toStrictEqual([row.values, undefined]);
});

test.each([
  { field: 'a tuple field', flag: 'slot', text: '["aisle", 3]', value: ['aisle', 3] },
  { field: 'an object field', flag: 'address', text: '{"city":"Porto"}', value: { city: 'Porto' } },
  {
    field: 'a list of objects',
    flag: 'stops',
    text: '[{"city":"Faro"}]',
    value: [{ city: 'Faro' }],
  },
  { field: 'a field with no one type', flag: 'parcel', text: '12', value: 12 },
])('it takes $field as JSON text', (row) => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      slot: {
        type: 'array',
        prefixItems: [{ type: 'string' }, { type: 'number' }],
        items: false,
        minItems: 2,
        maxItems: 2,
      },
      address: {
        type: 'object',
        properties: { city: { type: 'string' } },
        required: ['city'],
        additionalProperties: false,
      },
      stops: {
        type: 'array',
        items: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
      },
      parcel: { anyOf: [{ type: 'string' }, { type: 'number' }] },
    },
    additionalProperties: false,
  });

  const parsed = resolveArgs(flags.args, parseArgs([`--${row.flag}`, row.text]));
  const actual: unknown = [parsed.values, parsed.error];

  expect(actual).toStrictEqual([{ [row.flag]: row.value }, undefined]);
});

test('it says in the help of a JSON-text flag and positional that each takes JSON text', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        address: { type: 'object', description: 'Where to send it' },
        origin: { type: 'object' },
      },
    },
    { positionals: ['origin'] },
  );

  expect([flags.args['address']?.description, flags.args['origin']?.description]).toStrictEqual([
    'Where to send it (JSON text)',
    'JSON text',
  ]);
});

test('it leaves the positionals out of the flags, and declares them after the flags', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        host: { type: 'string' },
        argv: { type: 'array', items: { type: 'string' } },
        quiet: { type: 'boolean' },
      },
      required: ['host', 'argv', 'quiet'],
      additionalProperties: false,
    },
    { positionals: ['host', 'argv'] },
  );

  expect(Object.entries(flags.args).map(([name, schema]) => [name, schema.type])).toStrictEqual([
    ['quiet', 'boolean'],
    ['host', 'positional'],
    ['argv', 'positional'],
    [extraWordsArg, 'positional'],
  ]);
});

test('it declares the positionals in the order given, the list taking many words, then the extra words', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        destination: { type: 'string' },
        source: { type: 'string' },
        sizes: { type: 'array', items: { type: 'number' } },
      },
      required: ['destination', 'sizes'],
      additionalProperties: false,
    },
    { positionals: ['source', 'destination', 'sizes'] },
  );

  expect(
    Object.entries(flags.args).map(([name, schema]) => [name, schema.multiple ?? false]),
  ).toStrictEqual([
    ['source', false],
    ['destination', false],
    ['sizes', true],
    [extraWordsArg, true],
  ]);
});

test('it marks a positional field, optional to gunshi and required by the input', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { shelf: { type: 'string', description: 'The shelf to fill' } },
      required: ['shelf'],
    },
    { positionals: ['shelf'] },
  );

  expect(flags).toStrictEqual({
    args: {
      shelf: {
        type: 'positional',
        required: false,
        parse: expect.any(Function),
        description: 'The shelf to fill',
      },
      [extraWordsArg]: { type: 'positional', required: false, multiple: true, hidden: true },
    },
    fields: [
      {
        field: 'shelf',
        flag: 'shelf',
        type: 'string',
        fromFile: false,
        repeated: false,
        required: true,
        positional: true,
        description: 'The shelf to fill',
      },
    ],
  });
});

test.each([
  { type: 'integer', word: '3', value: 3 },
  { type: 'number', word: '1.5', value: 1.5 },
  { type: 'number', word: 'large', value: 'large' },
  { type: 'number', word: ' ', value: ' ' },
  { type: 'boolean', word: 'true', value: true },
  { type: 'boolean', word: 'yes', value: 'yes' },
  { type: 'string', word: '42', value: '42' },
])('it converts the $type positional word $word to $value', (row) => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { value: { type: row.type } },
      required: ['value'],
      additionalProperties: false,
    },
    { positionals: ['value'] },
  );

  expect(resolveArgs(flags.args, parseArgs([row.word])).values).toStrictEqual({
    value: row.value,
  });
});

test.each([
  { argv: ['{"x":1}'], values: { origin: { x: 1 } } },
  { argv: ['{x:1}'], values: { origin: '{x:1}' } },
  {
    argv: ['{"x":1}', '{"x":2}', '{x:3}'],
    values: { origin: { x: 1 }, points: [{ x: 2 }, '{x:3}'] },
  },
])('it reads each positional word of $argv as JSON, or keeps it as text', (row) => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        origin: {
          type: 'object',
          properties: { x: { type: 'number' } },
          required: ['x'],
          additionalProperties: false,
        },
        points: {
          type: 'array',
          items: {
            type: 'object',
            properties: { x: { type: 'number' } },
            required: ['x'],
            additionalProperties: false,
          },
        },
      },
      required: ['origin', 'points'],
      additionalProperties: false,
    },
    { positionals: ['origin', 'points'] },
  );

  const parsed = resolveArgs(flags.args, parseArgs([...row.argv]));
  const actual: unknown = parsed.values;

  expect(actual).toStrictEqual(row.values);
});

test('it declares only the extra words for a schema with no fields', () => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {},
  });

  expect(flags).toStrictEqual({
    args: {
      [extraWordsArg]: { type: 'positional', required: false, multiple: true, hidden: true },
    },
    fields: [],
  });
});

test('it gives a flag its short flag, and a flag read from a file its file flag', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { reason: { type: 'string' }, labels: { type: 'object' } },
      required: ['reason'],
    },
    { flags: { reason: { short: 'r', fromFile: true }, labels: { fromFile: true } } },
  );

  expect(flags).toStrictEqual({
    args: {
      reason: { type: 'string', short: 'r' },
      'reason-file': {
        type: 'string',
        metavar: 'path',
        description: 'Read --reason from this file',
      },
      labels: {
        type: 'custom',
        metavar: 'json',
        parse: expect.any(Function),
        description: 'JSON text',
      },
      'labels-file': {
        type: 'string',
        metavar: 'path',
        description: 'Read --labels from this file',
      },
      [extraWordsArg]: { type: 'positional', required: false, multiple: true, hidden: true },
    },
    fields: [
      {
        field: 'reason',
        flag: 'reason',
        type: 'string',
        short: 'r',
        fromFile: true,
        repeated: false,
        required: true,
        positional: false,
      },
      {
        field: 'labels',
        flag: 'labels',
        type: 'json',
        fromFile: true,
        repeated: false,
        required: false,
        positional: false,
      },
    ],
  });
});

test('it has gunshi take a camel-case field as a kebab-case flag, with its short and negated forms', () => {
  const flags = buildGunshiFlags(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { shelfName: { type: 'string' }, dryRun: { type: 'boolean' } },
    },
    { flags: { shelfName: { short: 's' } } },
  );

  const long = resolveArgs(flags.args, parseArgs(['--shelf-name', 'aisle-4', '--no-dry-run']));
  const short = resolveArgs(flags.args, parseArgs(['-s', 'aisle-5', '--dry-run']));

  expect([long.values, short.values]).toStrictEqual([
    { 'shelf-name': 'aisle-4', 'dry-run': false },
    { 'shelf-name': 'aisle-5', 'dry-run': true },
  ]);
});

test.each([
  { field: 'memberID', flag: 'member-id' },
  { field: 'coverURL', flag: 'cover-url' },
  { field: 'coverURLText', flag: 'cover-url-text' },
  { field: 'memberIDs', flag: 'member-ids' },
  { field: 'ISBN', flag: 'isbn' },
  { field: 'isAShelf', flag: 'is-a-shelf' },
  { field: 'level2Shelf', flag: 'level2-shelf' },
  { field: 'caféName', flag: 'café-name' },
])('it has gunshi take the field $field as the flag --$flag', (row) => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { [row.field]: { type: 'string' } },
  });

  const parsed = resolveArgs(flags.args, parseArgs([`--${row.flag}`, 'a']));

  expect(parsed.values).toStrictEqual({ [row.flag]: 'a' });
});

test.each([
  {
    name: 'two fields map to one flag name',
    properties: { dryRun: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
    options: {},
    message: /Two fields map to the flag name `dry-run`/v,
  },
  {
    name: 'a field takes the negated name of a boolean flag',
    properties: { cache: { type: 'boolean' }, noCache: { type: 'boolean' } },
    options: {},
    message: /Two fields map to the flag name `no-cache`/v,
  },
  {
    name: 'a field takes the file flag of another',
    properties: { reason: { type: 'string' }, reasonFile: { type: 'string' } },
    options: { flags: { reason: { fromFile: true } } },
    message: /Two fields map to the flag name `reason-file`/v,
  },
  {
    name: 'two fields take one short flag',
    properties: { reason: { type: 'string' }, repo: { type: 'string' } },
    options: { flags: { reason: { short: 'r' }, repo: { short: 'r' } } },
    message: /Two fields take the short flag `-r`/v,
  },
  {
    name: 'a short flag is longer than one letter',
    properties: { reason: { type: 'string' } },
    options: { flags: { reason: { short: 're' } } },
    message: /The short flag of `reason` must be one letter/v,
  },
  {
    name: '`fromFile` is set on a positional',
    properties: { reason: { type: 'string' } },
    options: { positionals: ['reason'], flags: { reason: { fromFile: true } } },
    message: /The positional `reason` takes no `short` and no `fromFile`/v,
  },
  {
    name: '`short` is set on a positional',
    properties: { reason: { type: 'string' } },
    options: { positionals: ['reason'], flags: { reason: { short: 'r' } } },
    message: /The positional `reason` takes no `short` and no `fromFile`/v,
  },
  {
    name: '`fromFile` is set on a number flag',
    properties: { count: { type: 'number' } },
    options: { flags: { count: { fromFile: true } } },
    message: /--count can't be read from a file/v,
  },
  {
    name: '`fromFile` is set on a boolean flag',
    properties: { loud: { type: 'boolean' } },
    options: { flags: { loud: { fromFile: true } } },
    message: /--loud can't be read from a file/v,
  },
  {
    name: '`fromFile` is set on a list flag',
    properties: { tags: { type: 'array', items: { type: 'string' } } },
    options: { flags: { tags: { fromFile: true } } },
    message: /--tags can't be read from a file/v,
  },
  {
    name: 'a flag override names a field the schema lacks',
    properties: { reason: { type: 'string' } },
    options: { flags: { shelf: { short: 's' } } },
    message: /The input schema has no field `shelf`/v,
  },
  {
    name: 'a positional names a field the schema lacks',
    properties: { reason: { type: 'string' } },
    options: { positionals: ['shelf'] },
    message: /The input schema has no field `shelf`/v,
  },
  {
    name: 'an option names a key every object inherits',
    properties: { reason: { type: 'string' } },
    options: { positionals: ['constructor'] },
    message: /The input schema has no field `constructor`/v,
  },
  {
    name: 'a positional is listed twice',
    properties: { reason: { type: 'string' } },
    options: { positionals: ['reason', 'reason'] },
    message: /The positional `reason` is listed twice/v,
  },
  {
    name: 'a list positional comes before another',
    properties: { tags: { type: 'array', items: { type: 'string' } }, shelf: { type: 'string' } },
    options: { positionals: ['tags', 'shelf'] },
    message: /The positional `tags` takes a list, so it must come last/v,
  },
] as const)('it throws when $name', (row) => {
  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: row.properties,
  };

  expect(() => buildGunshiFlags(schema, row.options)).toThrowWithMessage(Error, row.message);
});

test('it maps the input schema that zod gives for a close command to flags', () => {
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

  expect([flags.fields, Object.keys(flags.args).slice(0, -1)]).toStrictEqual([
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
  ]);
});

test('it maps the input schema that zod gives for an edit command to flags', () => {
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

  expect([
    flags.fields.map((field) => [field.field, field.flag, field.type, field.repeated]),
    flags.fields.filter((field) => field.positional).map((field) => field.field),
    flags.args,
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
  ]);
});

test('it maps the input schema that zod gives for a note command to flags', () => {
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

  expect([flags.fields, Object.keys(flags.args).slice(0, -1)]).toStrictEqual([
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
  ]);
});

test('it maps a list of enum values to a repeated flag that takes the choices and `[]`', () => {
  const flags = buildGunshiFlags({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { colours: { type: 'array', items: { type: 'string', enum: ['red', 'blue'] } } },
    required: ['colours'],
  });

  expect(flags).toStrictEqual({
    args: {
      colours: { type: 'enum', choices: ['red', 'blue', '[]'], multiple: true },
      [extraWordsArg]: { type: 'positional', required: false, multiple: true, hidden: true },
    },
    fields: [
      {
        field: 'colours',
        flag: 'colours',
        type: 'string',
        choices: ['red', 'blue'],
        fromFile: false,
        repeated: true,
        required: true,
        positional: false,
      },
    ],
  });
});
