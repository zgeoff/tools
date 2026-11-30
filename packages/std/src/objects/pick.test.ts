import { expect, expectTypeOf, test } from 'bun:test';
import { pick } from './pick.ts';

interface Kettle {
  readonly volume: number;
  readonly color: string;
  readonly label?: string;
}

test('it copies only the listed keys', () => {
  const kettle: Kettle = { volume: 2, color: 'teal', label: 'office' };

  expect(pick(kettle, ['volume', 'label'])).toStrictEqual({ volume: 2, label: 'office' });
});

test('it leaves out a listed key the object lacks', () => {
  const kettle: Kettle = { volume: 2, color: 'teal' };
  const picked = pick(kettle, ['volume', 'label']);

  expect(Reflect.ownKeys(picked)).toStrictEqual(['volume']);
});

test('it returns a new object and leaves the input untouched', () => {
  const kettle: Kettle = { volume: 2, color: 'teal' };
  const picked = pick(kettle, ['volume']);

  expect(picked).not.toBe(kettle);
  expect(kettle).toStrictEqual({ volume: 2, color: 'teal' });
});

test('it types the copy as only the listed keys', () => {
  const kettle: Kettle = { volume: 2, color: 'teal' };
  const picked = pick(kettle, ['volume']);

  expectTypeOf(picked).toEqualTypeOf<Pick<Kettle, 'volume'>>();
  expectTypeOf(picked).not.toHaveProperty('color');

  expect(picked).toStrictEqual({ volume: 2 });
});

test('it takes only the keys of the type', () => {
  expectTypeOf<Parameters<typeof pick<Kettle, keyof Kettle>>[1]>().toEqualTypeOf<
    readonly (keyof Kettle)[]
  >();

  expectTypeOf<'spout'>().not.toExtend<keyof Kettle>();
});
