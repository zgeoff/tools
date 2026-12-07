import { expect, test } from 'bun:test';
import { collectSchemaProperties } from './collect-schema-properties.ts';

test('it reads the schema of each field, and whether the input requires it', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      sku: { type: 'string', description: 'The product' },
      tags: { type: 'array', items: { type: 'string' } },
      count: { default: 1, type: 'number' },
    },
    required: ['sku', 'tags'],
    additionalProperties: false,
  });

  expect(properties).toStrictEqual({
    sku: { schema: { type: 'string', description: 'The product' }, required: true },
    tags: { schema: { type: 'array', items: { type: 'string' } }, required: true },
    count: { schema: { default: 1, type: 'number' }, required: false },
  });
});

test('it reads the fields of a schema, a branch and a field that each sit under `$defs`', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $ref: '#/$defs/ShipArgs',
    $defs: {
      ShipArgs: {
        anyOf: [
          { $ref: '#/$defs/Pickup' },
          {
            type: 'object',
            properties: {
              mode: { type: 'string', const: 'post' },
              shelf: { $ref: '#/$defs/Shelf' },
            },
            required: ['mode', 'shelf'],
            additionalProperties: false,
          },
        ],
      },
      Pickup: {
        type: 'object',
        properties: { mode: { type: 'string', const: 'pickup' }, counter: { type: 'string' } },
        required: ['mode', 'counter'],
        additionalProperties: false,
      },
      Shelf: { type: 'string' },
    },
  });

  expect(properties).toStrictEqual({
    mode: { schema: { type: 'string', const: 'pickup' }, required: true },
    counter: { schema: { type: 'string' }, required: false },
    shelf: { schema: { type: 'string' }, required: false },
  });
});

test('it reads the fields of a branch whose `$defs` name holds a slash and a tilde', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    anyOf: [{ $ref: '#/$defs/shipping~1pickup~0desk' }, { $ref: '#/$defs/shipping~1post' }],
    $defs: {
      'shipping/pickup~desk': {
        type: 'object',
        properties: { mode: { type: 'string', const: 'pickup' }, counter: { type: 'string' } },
        required: ['mode', 'counter'],
        additionalProperties: false,
      },
      'shipping/post': {
        type: 'object',
        properties: { mode: { type: 'string', const: 'post' }, shelf: { type: 'string' } },
        required: ['mode', 'shelf'],
        additionalProperties: false,
      },
    },
  });

  expect(properties).toStrictEqual({
    mode: { schema: { type: 'string', const: 'pickup' }, required: true },
    counter: { schema: { type: 'string' }, required: false },
    shelf: { schema: { type: 'string' }, required: false },
  });
});

test('it reads a field named after a key every object inherits', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { constructor: { type: 'string' }, toString: { type: 'number' } },
    required: ['constructor', 'toString'],
    additionalProperties: false,
  });

  expect(properties).toStrictEqual({
    constructor: { schema: { type: 'string' }, required: true },
    toString: { schema: { type: 'number' }, required: true },
  });
});

test('it reads the fields of every branch of a `oneOf` union', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    oneOf: [
      {
        type: 'object',
        properties: { mode: { type: 'string', const: 'post' }, town: { type: 'string' } },
        required: ['mode', 'town'],
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: { mode: { type: 'string', const: 'pickup' }, counter: { type: 'number' } },
        required: ['mode', 'counter'],
        additionalProperties: false,
      },
    ],
  });

  expect(properties).toStrictEqual({
    mode: { schema: { type: 'string', const: 'post' }, required: true },
    town: { schema: { type: 'string' }, required: false },
    counter: { schema: { type: 'number' }, required: false },
  });
});

test('it reads a field that two union branches type differently as an empty schema', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    anyOf: [
      {
        type: 'object',
        properties: { parcel: { type: 'string' } },
        required: ['parcel'],
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: { parcel: { type: 'number' }, fragile: { type: 'boolean' } },
        required: ['parcel', 'fragile'],
        additionalProperties: false,
      },
    ],
  });

  expect(properties).toStrictEqual({
    parcel: { schema: {}, required: true },
    fragile: { schema: { type: 'boolean' }, required: false },
  });
});

test('it reads a list field whose items two union branches type differently as an empty schema', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    oneOf: [
      {
        type: 'object',
        properties: {
          kind: { type: 'string', const: 'words' },
          items: { type: 'array', items: { type: 'string' } },
        },
        required: ['kind', 'items'],
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: {
          kind: { type: 'string', const: 'sizes' },
          items: { type: 'array', items: { type: 'number' } },
        },
        required: ['kind', 'items'],
        additionalProperties: false,
      },
    ],
  });

  expect(properties['items']).toStrictEqual({ schema: {}, required: true });
});

test('it joins the choices of an enum field that two union branches declare', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    anyOf: [
      {
        type: 'object',
        properties: { size: { type: 'string', enum: ['xs', 's'] } },
        required: ['size'],
        additionalProperties: false,
      },
      {
        type: 'object',
        properties: {
          size: { type: 'string', enum: ['l', 'xl'] },
          crate: { type: 'boolean' },
        },
        required: ['size', 'crate'],
        additionalProperties: false,
      },
    ],
  });

  expect(properties['size']).toStrictEqual({
    schema: { type: 'string', enum: ['xs', 's', 'l', 'xl'] },
    required: true,
  });
});

test('it reads the fields of every part of an `allOf`, required when any part requires them', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    allOf: [
      {
        type: 'object',
        properties: { shelf: { type: 'string' }, note: { type: 'string' } },
        required: ['shelf'],
      },
      {
        type: 'object',
        properties: { note: { type: 'string' }, count: { type: 'integer' } },
        required: ['note'],
      },
    ],
  });

  expect(properties).toStrictEqual({
    shelf: { schema: { type: 'string' }, required: true },
    note: { schema: { type: 'string' }, required: true },
    count: { schema: { type: 'integer' }, required: false },
  });
});

test('it reads the fields beside an `allOf` and under a union inside one of its parts', () => {
  const properties = collectSchemaProperties({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { shelf: { type: 'string' } },
    required: ['shelf'],
    allOf: [
      {
        anyOf: [
          { type: 'object', properties: { aisle: { type: 'number' } }, required: ['aisle'] },
          { type: 'object', properties: { bay: { type: 'string' } }, required: ['bay'] },
        ],
      },
    ],
  });

  expect(properties).toStrictEqual({
    shelf: { schema: { type: 'string' }, required: true },
    aisle: { schema: { type: 'number' }, required: false },
    bay: { schema: { type: 'string' }, required: false },
  });
});

test.each([
  ['a schema that is no object', true],
  ['a schema with no fields', { type: 'string' }],
  ['a reference to a missing definition', { $ref: '#/$defs/Missing' }],
])('it reads no field from %s', (_name, jsonSchema) => {
  expect(collectSchemaProperties(jsonSchema)).toStrictEqual({});
});
