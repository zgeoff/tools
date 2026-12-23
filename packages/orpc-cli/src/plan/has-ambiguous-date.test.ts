import { expect, test } from 'bun:test';
import { z } from 'zod';
import { buildJSONSchema } from './build-json-schema.ts';
import { hasAmbiguousDate } from './has-ambiguous-date.ts';

test('it passes a schema whose every date has a place of its own', () => {
  const due = z.object({ due: z.date() });
  const note = z.object({ note: z.string() });

  const schema = z.object({
    due: z.date(),
    returned: z.date().nullable(),
    visits: z.array(z.date()),
    slot: z.tuple([z.string(), z.date()]),
    byShelf: z.record(z.string(), z.date()),
    anyOf: z.date(),
    size: z.union([z.string(), z.number()]),
    loan: z.intersection(due, note),
  });

  const jsonSchema = buildJSONSchema([schema], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeFalse();
});

test('it finds a date in a union', () => {
  const jsonSchema = buildJSONSchema([z.union([z.date(), z.number()])], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeTrue();
});

test('it finds a date in one member of a discriminated union', () => {
  const note = z.object({ kind: z.literal('note'), at: z.string() });
  const visit = z.object({ kind: z.literal('visit'), at: z.date() });
  const jsonSchema = buildJSONSchema([z.discriminatedUnion('kind', [note, visit])], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeTrue();
});

test('it finds a date in a pattern record', () => {
  const rooms = z.looseRecord(z.string().regex(/properties/v), z.date());
  const jsonSchema = buildJSONSchema([rooms], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeTrue();
});

test('it finds a date in one of two joined schemas', () => {
  const from = z.object({ from: z.date() });
  const note = z.object({ note: z.string() });
  const jsonSchema = buildJSONSchema([from, note], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeTrue();
});

test('it finds the date of a shared definition that a union holds', () => {
  const stop = z.object({ at: z.date() }).meta({ id: 'stop' });
  const schema = z.object({ from: stop, to: z.union([stop, z.string()]) });
  const jsonSchema = buildJSONSchema([schema], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeTrue();
});

test('it passes a default that spells the mark of a date', () => {
  const marked = z.object({ 'x-native-type': z.string() }).default({ 'x-native-type': 'date' });
  const jsonSchema = buildJSONSchema([z.union([marked, z.number()])], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeFalse();
});

test('it ends on a schema that holds itself', () => {
  const visit = z.object({
    at: z.date(),
    get next() {
      return visit.optional();
    },
  });

  const jsonSchema = buildJSONSchema([visit], 'input');

  expect(hasAmbiguousDate(jsonSchema)).toBeFalse();
});
