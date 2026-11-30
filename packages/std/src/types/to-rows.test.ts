import { expect, expectTypeOf, test } from 'bun:test';
import { toRows } from './to-rows.ts';

interface Plant {
  readonly species: string;
}

test('it returns the rows it is given', () => {
  const rows: unknown[] = [{ species: 'fern' }];
  const plants: unknown = toRows<Plant>(rows);

  expect(plants).toBe(rows);
});

test('it types the rows as the row type the caller names', () => {
  const rows: unknown[] = [{ species: 'fern' }];
  const plants = toRows<Plant>(rows);

  expectTypeOf(plants).toEqualTypeOf<Plant[]>();

  expect(plants.map((plant) => plant.species)).toStrictEqual(['fern']);
});
