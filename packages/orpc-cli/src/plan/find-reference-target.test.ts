import { expect, test } from 'bun:test';
import { findReferenceTarget } from './find-reference-target.ts';

test.each(['shelf', 'top%20shelf', 'shelf/~top'])('it finds the definition %p', (name) => {
  const pointer = name.replaceAll('~', '~0').replaceAll('/', '~1');

  expect(
    findReferenceTarget({ $defs: { [name]: { type: 'string' } } }, `#/$defs/${pointer}`),
  ).toStrictEqual({ type: 'string' });
});

test('it finds a schema below the root', () => {
  const root = { properties: { desk: { type: 'string' } } };

  expect(findReferenceTarget(root, '#/properties/desk')).toStrictEqual({ type: 'string' });
});

test('it finds the root', () => {
  expect(findReferenceTarget({ type: 'object' }, '#')).toStrictEqual({ type: 'object' });
});

test.each([{ reference: undefined }, { reference: '#shelf' }, { reference: '#/$defs/desk' }])(
  'it finds nothing for $reference',
  (row) => {
    expect(
      findReferenceTarget({ $defs: { shelf: { type: 'string' } } }, row.reference),
    ).toBeUndefined();
  },
);
