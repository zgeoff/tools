import { expect, expectTypeOf, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { isRecord } from '../guards/is-record.ts';
import { toExactOptional } from './to-exact-optional.ts';

test('it drops the keys whose value is undefined', () => {
  const input: { label: string | undefined; count: number } = { label: undefined, count: 1 };

  expect(toExactOptional(input)).toStrictEqual({ count: 1 });
});

test('it keeps the keys whose value is defined', () => {
  const input: { label: string | undefined; count: number } = { label: 'x', count: 1 };

  expect(toExactOptional(input)).toStrictEqual({ label: 'x', count: 1 });
});

test('it keeps null values', () => {
  const input: { label: string | null; count: number | undefined } = {
    label: null,
    count: undefined,
  };

  expect(toExactOptional(input)).toStrictEqual({ label: null });
});

test('it keeps falsy values that are not undefined', () => {
  const input = { zero: 0, empty: '', no: false, nan: Number.NaN };

  expect(toExactOptional(input)).toStrictEqual({ zero: 0, empty: '', no: false, nan: Number.NaN });
});

test('it returns a new object and leaves the input untouched', () => {
  const input: { label: string | undefined; count: number } = { label: undefined, count: 1 };
  const result = toExactOptional(input);

  expect(result).not.toBe(input);
  expect(input).toStrictEqual({ label: undefined, count: 1 });
  expect(input).toContainAllKeys(['label', 'count']);
});

test('it returns an empty object when every value is undefined', () => {
  const input: { label: string | undefined; count: number | undefined } = {
    label: undefined,
    count: undefined,
  };

  expect(toExactOptional(input)).toBeEmpty();
});

test('it types undefined-admitting keys as optional without undefined', () => {
  const input: { label: string | undefined; count: number } = { label: 'x', count: 1 };
  const result: { label?: string; count: number } = toExactOptional(input);

  expectTypeOf(toExactOptional(input)).not.toExtend<{
    label: string | undefined;
    count: number;
  }>();

  expect(result).toStrictEqual({ label: 'x', count: 1 });
});

test('it types an optional input key as optional without undefined', () => {
  const input: { label?: string | undefined; count: number | null } = { count: null };
  const result: { label?: string; count: number | null } = toExactOptional(input);

  expect(result).toStrictEqual({ count: null });
});

test('it keeps symbol keys and drops undefined ones', () => {
  const kept = Symbol('kept');
  const dropped = Symbol('dropped');

  const input: { [kept]: string; [dropped]: string | undefined } = {
    [kept]: 'x',
    [dropped]: undefined,
  };

  const result: { [kept]: string; [dropped]?: string } = toExactOptional(input);

  expect(result[kept]).toBe('x');
  expect(Reflect.ownKeys(result)).toStrictEqual([kept]);
});

test('it keeps a non-enumerable key, still non-enumerable', () => {
  const input = Object.defineProperty({ label: 1 }, 'hidden', { value: 2, enumerable: false });
  const result = toExactOptional(input);

  expect({
    keys: Reflect.ownKeys(result),
    hidden: Object.getOwnPropertyDescriptor(result, 'hidden'),
  }).toStrictEqual({
    keys: ['label', 'hidden'],
    hidden: { value: 2, writable: true, enumerable: false, configurable: true },
  });
});

test('it throws rather than drop a key whose name the prototype holds', () => {
  const input: { toString: string | undefined } = { toString: undefined };

  expect(() => toExactOptional(input)).toThrowWithMessage(TypeError, /toString/u);
});

test('it copies a plain object from another realm', () => {
  const input: unknown = runInNewContext('({ colour: "teal", label: undefined })');

  expect(isRecord(input) && Reflect.ownKeys(toExactOptional(input))).toStrictEqual(['colour']);
});

test('it keeps each member of a union input with its own keys', () => {
  type Shape = { kind: 'circle'; radius: number | undefined } | { kind: 'square'; side: number };

  const input: Shape[] = [
    { kind: 'circle', radius: undefined },
    { kind: 'square', side: 2 },
  ];

  const result: ({ kind: 'circle'; radius?: number } | { kind: 'square'; side: number })[] =
    input.map((shape) => toExactOptional(shape));

  expect(result).toStrictEqual([{ kind: 'circle' }, { kind: 'square', side: 2 }]);
});

test('it takes a type whose keys are readonly', () => {
  interface Label {
    readonly text: string | undefined;
  }

  expectTypeOf(toExactOptional<Label>).parameters.toEqualTypeOf<[Label]>();
});

test('it throws for a class instance, whose methods and private fields a copy cannot keep', () => {
  class KettleError extends Error {
    override name = 'KettleError';

    readonly #litres = 2;

    get litres(): number {
      return this.#litres;
    }
  }

  expect(() => toExactOptional(new KettleError())).toThrowWithMessage(TypeError, /plain object/u);
});

test('it throws for an instance whose class prototype has a null prototype', () => {
  const kettle = {};
  const kettlePrototype = { constructor: Date };

  Reflect.setPrototypeOf(kettlePrototype, null);
  Reflect.setPrototypeOf(kettle, kettlePrototype);

  expect(() => toExactOptional(kettle)).toThrowWithMessage(TypeError, /plain object/u);
});

test('it throws for a prototype whose constructor is a bound Object', () => {
  const input = {};
  const fakePrototype = { constructor: Object.bind(null) };

  Reflect.setPrototypeOf(fakePrototype, null);
  Reflect.setPrototypeOf(input, fakePrototype);

  expect(() => toExactOptional(input)).toThrowWithMessage(TypeError, /plain object/u);
});

test('it throws for an object whose prototype is another object, before it reads a key', () => {
  const reads: string[] = [];

  const input = {
    get colour(): string {
      reads.push('colour');

      return 'teal';
    },
  };

  Reflect.setPrototypeOf(input, { size: 2 });

  expect(() => toExactOptional(input)).toThrowWithMessage(TypeError, /plain object/u);
  expect(reads).toStrictEqual([]);
});

test('it keeps a null prototype', () => {
  const input: Record<string, string | undefined> = {};

  Reflect.setPrototypeOf(input, null);

  input['colour'] = 'teal';
  input['label'] = undefined;

  const result = toExactOptional(input);

  expect({ prototype: Reflect.getPrototypeOf(result), result: { ...result } }).toStrictEqual({
    prototype: null,
    result: { colour: 'teal' },
  });
});
