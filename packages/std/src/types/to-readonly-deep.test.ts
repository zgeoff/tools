import { expect, expectTypeOf, test } from 'bun:test';
import { toReadonlyDeep } from './to-readonly-deep.ts';
import type { ReadonlyDeep } from './to-readonly-deep.ts';

interface Shelf {
  label: string;
  books: { title: string; tags: string[] }[];
  lent: Map<string, { due: Date }>;
}

test('it returns the same value', () => {
  const shelf: Shelf = {
    label: 'garden',
    books: [{ title: 'Ferns', tags: ['plants'] }],
    lent: new Map([['Mosses', { due: new Date('2026-02-01') }]]),
  };

  expect(toReadonlyDeep(shelf)).toBe(shelf);
});

test('it types every nested key as readonly', () => {
  const shelf: ReadonlyDeep<Shelf> = toReadonlyDeep({
    label: 'garden',
    books: [{ title: 'Ferns', tags: ['plants'] }],
    lent: new Map([['Mosses', { due: new Date('2026-02-01') }]]),
  });

  const [book] = shelf.books;

  expectTypeOf(shelf.books[0]?.tags).toEqualTypeOf<readonly string[] | undefined>();

  expect(book?.tags).toStrictEqual(['plants']);
});

test('it types a nested key as unassignable', () => {
  const shelf: Shelf = {
    label: 'garden',
    books: [{ title: 'Ferns', tags: ['plants'] }],
    lent: new Map([['Mosses', { due: new Date('2026-02-01') }]]),
  };

  const [book] = toReadonlyDeep(shelf).books;

  expectTypeOf(book).toEqualTypeOf<
    { readonly title: string; readonly tags: readonly string[] } | undefined
  >();

  expect(book?.title).toBe('Ferns');
});

test('it types a Map as a ReadonlyMap of readonly values', () => {
  const shelf: Shelf = {
    label: 'garden',
    books: [{ title: 'Ferns', tags: ['plants'] }],
    lent: new Map([['Mosses', { due: new Date('2026-02-01') }]]),
  };

  const lent = toReadonlyDeep(shelf).lent;

  expectTypeOf(lent).toEqualTypeOf<ReadonlyMap<string, { readonly due: Date }>>();
  expectTypeOf(lent).not.toHaveProperty('set');

  expect(lent.size).toBe(1);
});
