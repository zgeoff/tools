import { expect, test } from 'bun:test';
import { z } from 'zod';
import { buildJSONSchema } from '../plan/build-json-schema.ts';
import { toDatedInput } from './to-dated-input.ts';

test.each([
  {
    title: 'a field, beside a string that holds one',
    schema: z.object({ due: z.date(), note: z.string() }),
    input: { due: '2026-03-14T12:00:00Z', note: '2026-03-14T12:00:00Z' },
    expected: { due: new Date('2026-03-14T12:00:00.000Z'), note: '2026-03-14T12:00:00Z' },
  },
  {
    title: 'the items of a list',
    schema: z.array(z.date()),
    input: ['2026-03-14T12:00:00Z'],
    expected: [new Date('2026-03-14T12:00:00.000Z')],
  },
  {
    title: 'the places of a tuple',
    schema: z.tuple([z.string(), z.date()]),
    input: ['2026-03-14T12:00:00Z', '2026-03-14T12:00:00Z'],
    expected: ['2026-03-14T12:00:00Z', new Date('2026-03-14T12:00:00.000Z')],
  },
  {
    title: 'the values of a record',
    schema: z.record(z.string(), z.date()),
    input: { 'm-2': '2026-03-14T12:00:00Z' },
    expected: { 'm-2': new Date('2026-03-14T12:00:00.000Z') },
  },
  {
    title: 'a field that may be null',
    schema: z.object({ due: z.date().nullable(), returned: z.date().nullable() }),
    input: { due: '2026-03-14T12:00:00Z', returned: null },
    expected: { due: new Date('2026-03-14T12:00:00.000Z'), returned: null },
  },
  {
    title: 'an input that is a date alone',
    schema: z.date(),
    input: '2026-03-14T12:00:00Z',
    expected: new Date('2026-03-14T12:00:00.000Z'),
  },
])('it reads the date of $title', (row) => {
  const jsonSchema = buildJSONSchema([row.schema], 'input');

  expect(toDatedInput(jsonSchema, row.input)).toStrictEqual(row.expected);
});

test('it reads the date of a definition that two fields share', () => {
  const stop = z.object({ at: z.date() }).meta({ id: 'stop%/~' });
  const jsonSchema = buildJSONSchema([z.object({ from: stop, to: stop })], 'input');

  const dated = toDatedInput(jsonSchema, {
    from: { at: '2026-03-14T12:00:00Z' },
    to: { at: '2026-03-14T12:00:00Z' },
  });

  expect(dated).toStrictEqual({
    from: { at: new Date('2026-03-14T12:00:00.000Z') },
    to: { at: new Date('2026-03-14T12:00:00.000Z') },
  });
});

test('it reads the dates of a schema that holds itself', () => {
  const visit = z.object({
    at: z.date(),
    get next() {
      return visit.optional();
    },
  });

  const jsonSchema = buildJSONSchema([visit], 'input');

  const dated = toDatedInput(jsonSchema, {
    at: '2026-03-14T12:00:00Z',
    next: { at: '2026-03-14T12:00:00Z' },
  });

  expect(dated).toStrictEqual({
    at: new Date('2026-03-14T12:00:00.000Z'),
    next: { at: new Date('2026-03-14T12:00:00.000Z') },
  });
});

test('it leaves text that holds no date, for the server to refuse', () => {
  const jsonSchema = buildJSONSchema([z.object({ due: z.date() })], 'input');

  expect(toDatedInput(jsonSchema, { due: 'tomorrow' })).toStrictEqual({ due: 'tomorrow' });
});

test('it leaves a field that the schema does not name', () => {
  const jsonSchema = buildJSONSchema([z.object({ due: z.date() })], 'input');

  expect(toDatedInput(jsonSchema, { extra: '2026-03-14' })).toStrictEqual({ extra: '2026-03-14' });
});
