import { expect, test } from 'bun:test';
import { findNullableOption } from './find-nullable-option.ts';

test('it finds the schema beside null', () => {
  expect(findNullableOption({ anyOf: [{ type: 'null' }, { type: 'number' }] })).toStrictEqual({
    type: 'number',
  });
});

test.each([
  { title: 'a schema with no union', schema: { type: 'string' } },
  { title: 'a union without null', schema: { anyOf: [{ type: 'string' }, { type: 'number' }] } },
  {
    title: 'a union of null and two schemas',
    schema: { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'null' }] },
  },
])('it finds none in $title', (row) => {
  expect(findNullableOption(row.schema)).toBeUndefined();
});
