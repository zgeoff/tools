import { expect, test } from 'bun:test';
import { findField } from './find-field.ts';

test('it returns the field of an object', () => {
  expect(findField({ kettle: 'hot' }, 'kettle')).toBe('hot');
});

test.each([
  { title: 'a missing field', value: { kettle: 'hot' } },
  { title: 'text', value: 'kettle' },
  { title: 'null', value: null },
])('it returns undefined for $title', (row) => {
  expect(findField(row.value, 'cup')).toBeUndefined();
});
