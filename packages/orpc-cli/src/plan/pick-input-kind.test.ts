import { expect, test } from 'bun:test';
import { pickInputKind } from './pick-input-kind.ts';

test('it picks none for a procedure with no input schema', () => {
  expect(pickInputKind(undefined)).toBe('none');
});

test.each([
  { shape: 'an object with no fields', jsonSchema: { type: 'object', properties: {} } },
  { shape: 'properties with no type', jsonSchema: { properties: { shelf: { type: 'string' } } } },
  {
    shape: 'two objects joined by allOf',
    jsonSchema: { allOf: [{ type: 'object' }, { type: 'object' }] },
  },
  {
    shape: 'a union of objects',
    jsonSchema: { anyOf: [{ type: 'object' }, { type: 'object', properties: {} }] },
  },
  {
    shape: 'a reference to an object',
    jsonSchema: { $ref: '#/$defs/shelf', $defs: { shelf: { type: 'object' } } },
  },
])('it picks object for $shape', (row) => {
  expect(pickInputKind(row.jsonSchema)).toBe('object');
});

test.each([
  { shape: 'a number', jsonSchema: { type: 'number' } },
  { shape: 'a list', jsonSchema: { type: 'array', items: { type: 'object' } } },
  {
    shape: 'a union of an object and text',
    jsonSchema: { anyOf: [{ type: 'object' }, { type: 'string' }] },
  },
  { shape: 'a schema with no constraint', jsonSchema: {} },
  {
    shape: 'a reference to itself',
    jsonSchema: { $ref: '#/$defs/loop', $defs: { loop: { $ref: '#/$defs/loop' } } },
  },
])('it picks value for $shape', (row) => {
  expect(pickInputKind(row.jsonSchema)).toBe('value');
});
