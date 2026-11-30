import { expect, expectTypeOf, test } from 'bun:test';
import { isRecord } from '../guards/is-record.ts';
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

test('it copies a __proto__ key as an own key and keeps the plain prototype', () => {
  const parsed: unknown = JSON.parse('{"__proto__":{"polluted":true},"name":"kettle"}');
  const value: Record<string, unknown> = isRecord(parsed) ? parsed : {};
  const picked = pick(value, ['__proto__', 'name']);

  expect({
    keys: Reflect.ownKeys(picked),
    hasPlainPrototype: Object.getPrototypeOf(picked) === Object.prototype,
  }).toStrictEqual({ keys: ['__proto__', 'name'], hasPlainPrototype: true });
});

test('it types the copy as only the listed keys, each optional', () => {
  const kettle: Kettle = { volume: 2, color: 'teal' };
  const picked = pick(kettle, ['volume']);

  expectTypeOf(picked).toEqualTypeOf<Partial<Pick<Kettle, 'volume'>>>();
  expectTypeOf(picked).not.toHaveProperty('color');

  expect(picked).toStrictEqual({ volume: 2 });
});

test('it types a required key as optional, since a key list can hold fewer keys than its type', () => {
  const kettle: Kettle = { volume: 2, color: 'teal' };
  const keys: ('volume' | 'color')[] = ['volume'];
  const picked = pick(kettle, keys);

  expectTypeOf(picked.color).toEqualTypeOf<string | undefined>();

  expect(picked.color).toBeUndefined();
});

test('it takes only the keys of the type', () => {
  expectTypeOf(pick).toEqualTypeOf<
    <T extends object, K extends keyof T>(value: T, keys: readonly K[]) => Partial<Pick<T, K>>
  >();
});
