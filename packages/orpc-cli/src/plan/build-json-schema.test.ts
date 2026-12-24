import { expect, test } from 'bun:test';
import type { AnySchema } from '@orpc/contract';
import { z } from 'zod';
import { buildJSONSchema } from './build-json-schema.ts';

test('it gives the JSON Schema of one schema as it is', () => {
  const jsonSchema = buildJSONSchema([z.object({ shelf: z.string() })], 'input');

  expect(jsonSchema).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { shelf: { type: 'string' } },
    required: ['shelf'],
  });
});

test('it joins several schemas with allOf, and lifts the definitions of each to the root under its own names', () => {
  const shelf = z.object({ name: z.string() }).meta({ id: 'shelf' });

  const jsonSchema = buildJSONSchema(
    [z.object({ from: shelf, to: shelf }), z.object({ note: z.string() })],
    'input',
  );

  expect(jsonSchema).toStrictEqual({
    allOf: [
      {
        type: 'object',
        properties: {
          from: { $ref: '#/$defs/schema-1-shelf' },
          to: { $ref: '#/$defs/schema-1-shelf' },
        },
        required: ['from', 'to'],
      },
      { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
    ],
    $defs: {
      'schema-1-shelf': {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
    },
  });
});

test('it keeps apart two definitions that share a name in two schemas', () => {
  const jsonSchema = buildJSONSchema(
    [
      z.object({ one: z.string().meta({ id: 'code' }) }),
      z.object({ two: z.number().meta({ id: 'code' }) }),
    ],
    'input',
  );

  expect(jsonSchema).toStrictEqual({
    allOf: [
      {
        type: 'object',
        properties: { one: { $ref: '#/$defs/schema-1-code' } },
        required: ['one'],
      },
      {
        type: 'object',
        properties: { two: { $ref: '#/$defs/schema-2-code' } },
        required: ['two'],
      },
    ],
    $defs: {
      'schema-1-code': { type: 'string' },
      'schema-2-code': { type: 'number' },
    },
  });
});

test('it points a schema that holds itself at its own definition, never at the joined root', () => {
  const shelf = z.object({
    name: z.string(),
    get inside() {
      return shelf.optional();
    },
  });

  const jsonSchema = buildJSONSchema([shelf, z.object({ note: z.string() })], 'input');

  const shelfSchema = {
    type: 'object',
    properties: { name: { type: 'string' }, inside: { $ref: '#/$defs/schema-1' } },
    required: ['name'],
  };

  expect(jsonSchema).toStrictEqual({
    allOf: [
      shelfSchema,
      { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
    ],
    $defs: { 'schema-1': shelfSchema },
  });
});

test('it leaves a field named as a keyword, and a $ref inside data, as they are', () => {
  const standard = {
    version: 1 as const,
    vendor: 'plain',
    validate: (value: unknown) => ({ value }),
    jsonSchema: {
      input: () => ({
        type: 'object',
        properties: {
          default: { $ref: '#/$defs/code' },
          code: { $ref: '#/$defs/code', default: { $ref: '#/$defs/code' } },
        },
        $defs: { code: { type: 'object' } },
      }),
    },
  };

  const schema: AnySchema = { '~standard': standard };
  const jsonSchema = buildJSONSchema([schema, z.object({ note: z.string() })], 'input');

  expect(jsonSchema).toStrictEqual({
    allOf: [
      {
        type: 'object',
        properties: {
          default: { $ref: '#/$defs/schema-1-code' },
          code: { $ref: '#/$defs/schema-1-code', default: { $ref: '#/$defs/code' } },
        },
      },
      { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
    ],
    $defs: { 'schema-1-code': { type: 'object' } },
  });
});

test('it leaves a nested schema with its own $id as it is, with the definitions it points into', () => {
  const standard = {
    version: 1 as const,
    vendor: 'plain',
    validate: (value: unknown) => ({ value }),
    jsonSchema: {
      input: () => ({
        type: 'object',
        properties: {
          code: { $ref: '#/$defs/code' },
          shelf: {
            $id: 'https://library.test/shelf',
            type: 'object',
            properties: { code: { $ref: '#/$defs/code' }, inside: { $ref: '#' } },
            $defs: { code: { type: 'number' } },
          },
        },
        $defs: { code: { type: 'string' } },
      }),
    },
  };

  const schema: AnySchema = { '~standard': standard };
  const jsonSchema = buildJSONSchema([schema, z.object({ note: z.string() })], 'input');

  expect(jsonSchema).toStrictEqual({
    allOf: [
      {
        type: 'object',
        properties: {
          code: { $ref: '#/$defs/schema-1-code' },
          shelf: {
            $id: 'https://library.test/shelf',
            type: 'object',
            properties: { code: { $ref: '#/$defs/code' }, inside: { $ref: '#' } },
            $defs: { code: { type: 'number' } },
          },
        },
      },
      { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
    ],
    $defs: { 'schema-1-code': { type: 'string' } },
  });
});

test('it lifts the definitions of a schema with its own $id as it does any other, and drops the $id', () => {
  const shelfSchema = {
    $id: 'https://library.test/shelf',
    type: 'object',
    properties: {
      code: { $ref: 'https://library.test/shelf#/$defs/code' },
      inside: { $ref: '#' },
    },
    $defs: { code: { type: 'string' } },
  };

  const standard = {
    version: 1 as const,
    vendor: 'plain',
    validate: (value: unknown) => ({ value }),
    jsonSchema: { input: () => shelfSchema },
  };

  const schema: AnySchema = { '~standard': standard };
  const jsonSchema = buildJSONSchema([schema, z.object({ note: z.string() })], 'input');

  const joinedShelf = {
    type: 'object',
    properties: {
      code: { $ref: '#/$defs/schema-1-code' },
      inside: { $ref: '#/$defs/schema-1' },
    },
  };

  expect(jsonSchema).toStrictEqual({
    allOf: [
      joinedShelf,
      { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] },
    ],
    $defs: { 'schema-1-code': { type: 'string' }, 'schema-1': joinedShelf },
  });
});

test('it calls the converter of a schema as a method of its converters', () => {
  const standard = {
    version: 1 as const,
    vendor: 'plain',
    validate: (value: unknown) => ({ value }),
    jsonSchema: {
      shape: { type: 'string' },
      input() {
        return this.shape;
      },
    },
  };

  const schema: AnySchema = { '~standard': standard };

  expect(buildJSONSchema([schema], 'input')).toStrictEqual({ type: 'string' });
});

test('it gives the output form for the output direction', () => {
  const jsonSchema = buildJSONSchema([z.object({ days: z.number().default(14) })], 'output');

  expect(jsonSchema).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { days: { default: 14, type: 'number' } },
    required: ['days'],
    additionalProperties: false,
  });
});

test('it describes a date in an input as date-time text that is marked as a date', () => {
  const jsonSchema = buildJSONSchema(
    [z.object({ since: z.date().describe('The start') })],
    'input',
  );

  expect(jsonSchema).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      since: {
        description: 'The start',
        type: 'string',
        format: 'date-time',
        'x-native-type': 'date',
      },
    },
    required: ['since'],
  });
});

test('it describes a date in an output as date-time text', () => {
  const jsonSchema = buildJSONSchema([z.object({ since: z.date() })], 'output');

  expect(jsonSchema).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { since: { type: 'string', format: 'date-time' } },
    required: ['since'],
    additionalProperties: false,
  });
});

test('it marks the output of a transform, whose type nothing states', () => {
  const schema = z.object({ size: z.string().transform((text) => text.length) });

  expect(buildJSONSchema([schema], 'output')).toStrictEqual({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: { size: { 'x-unrepresentable': 'transform' } },
    required: ['size'],
    additionalProperties: false,
  });
});

test.each(['input', 'output'] as const)(
  'it throws for a schema with no JSON Schema form as an %s',
  (direction) => {
    const schema = z.object({ shelves: z.map(z.string(), z.number()) });

    expect(() => buildJSONSchema([schema], direction)).toThrowWithMessage(
      Error,
      /Map cannot be represented/v,
    );
  },
);

test('it throws for a schema whose library gives no Standard JSON Schema', () => {
  const schema: AnySchema = {
    '~standard': { version: 1, vendor: 'plain', validate: (value) => ({ value }) },
  };

  expect(() => buildJSONSchema([schema], 'input')).toThrowWithMessage(
    Error,
    /gives no Standard JSON Schema/v,
  );
});
