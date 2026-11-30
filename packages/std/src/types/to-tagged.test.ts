import { expect, expectTypeOf, test } from 'bun:test';
import type { Tagged } from 'type-fest';
import { toTagged } from './to-tagged.ts';

type OrderID = Tagged<string, 'OrderID'>;

type Quantity = Tagged<number, 'Quantity'>;

test('it returns the value it is given', () => {
  expect<string>(toTagged<OrderID>('order-7')).toBe('order-7');
});

test('it types a string as a tagged string', () => {
  const orderID: OrderID = toTagged<OrderID>('order-7');

  expectTypeOf<string>().not.toExtend<OrderID>();

  expect<string>(orderID).toBe('order-7');
});

test('it types a number as a tagged number', () => {
  const quantity: Quantity = toTagged<Quantity>(3);

  expect<number>(quantity).toBe(3);
});

test('it takes only a value of the base type of the tag', () => {
  expectTypeOf<Parameters<typeof toTagged<OrderID>>>().toEqualTypeOf<[value: string]>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof toTagged<OrderID>>[0]>();
});

test('it takes no value for a type that carries no tag', () => {
  expectTypeOf<Parameters<typeof toTagged<'small' | 'large'>>>().toEqualTypeOf<[value: never]>();
});

test('it takes no value for a tag over a literal base', () => {
  type Size = 'small' & { readonly brand: 'Size' };

  expectTypeOf<Parameters<typeof toTagged<Size>>>().toEqualTypeOf<[value: never]>();
});
