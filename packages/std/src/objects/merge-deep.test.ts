import { expect, expectTypeOf, test } from 'bun:test';
import { isRecord } from '../guards/is-record.ts';
import { mergeDeep } from './merge-deep.ts';
import type { PartialDeep } from './merge-deep.ts';

interface Settings {
  readonly theme: { readonly color: string; readonly size: number };
  readonly tags: readonly string[];
  readonly createdAt: Date;
  readonly note: string | undefined;
}

test('it merges a nested object key by key', () => {
  const base: Settings = {
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  };

  const merged = mergeDeep(base, { theme: { size: 14 } });

  expect(merged.theme).toStrictEqual({ color: 'teal', size: 14 });
});

test('it replaces an array whole', () => {
  const base: Settings = {
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  };

  const merged = mergeDeep(base, { tags: ['garden'] });

  expect(merged.tags).toStrictEqual(['garden']);
});

test('it replaces a Date whole', () => {
  const base: Settings = {
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  };

  const merged = mergeDeep(base, { createdAt: new Date('2026-06-01') });

  expect(merged.createdAt).toStrictEqual(new Date('2026-06-01'));
});

test('it sets a key to undefined when the type admits undefined', () => {
  const base: Settings = {
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  };

  const merged = mergeDeep(base, { note: undefined });

  expect(merged.note).toBeUndefined();
});

test('it keeps every key the patch leaves out', () => {
  const base: Settings = {
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  };

  const merged = mergeDeep(base, {});

  expect(merged).toStrictEqual({
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  });
});

test('it leaves the base and the patch untouched', () => {
  const base: Settings = {
    theme: { color: 'teal', size: 12 },
    tags: ['work', 'home'],
    createdAt: new Date('2026-01-01'),
    note: 'draft',
  };

  const patch = { theme: { size: 14 } };

  mergeDeep(base, patch);

  expect({ base, patch }).toStrictEqual({
    base: {
      theme: { color: 'teal', size: 12 },
      tags: ['work', 'home'],
      createdAt: new Date('2026-01-01'),
      note: 'draft',
    },
    patch: { theme: { size: 14 } },
  });
});

test('it merges a symbol key', () => {
  const marker = Symbol('marker');

  const base: { [marker]: { readonly seen: boolean; readonly count: number } } = {
    [marker]: { seen: false, count: 1 },
  };

  const merged = mergeDeep(base, { [marker]: { seen: true } });

  expect(merged[marker]).toStrictEqual({ seen: true, count: 1 });
});

test('it refuses an explicit undefined for a key whose type lacks it', () => {
  expectTypeOf<Parameters<typeof mergeDeep<Settings>>[1]>().toEqualTypeOf<PartialDeep<Settings>>();
  expectTypeOf<{ theme: undefined }>().not.toExtend<PartialDeep<Settings>>();
  expectTypeOf<{ note: undefined }>().toExtend<PartialDeep<Settings>>();
});

test('it keeps a __proto__ key of the patch as an own key and leaves the prototype alone', () => {
  const patch: unknown = JSON.parse('{"__proto__":{"isAdmin":true}}');

  if (!isRecord(patch)) {
    throw new Error('the patch is not a record');
  }

  const merged = mergeDeep<Record<string, unknown>>({}, patch);
  const prototype: unknown = Object.getPrototypeOf(merged);
  const isAdmin: unknown = Reflect.get(merged, 'isAdmin');
  const ownProto: unknown = Object.getOwnPropertyDescriptor(merged, '__proto__')?.value;

  expect({ prototype, isAdmin, ownProto }).toStrictEqual({
    prototype: Object.prototype,
    isAdmin: undefined,
    ownProto: { isAdmin: true },
  });
});

test('it replaces an array at the root whole', () => {
  expect(mergeDeep([1, 2], [3])).toStrictEqual([3]);
});

test('it replaces a Date at the root whole', () => {
  const merged = mergeDeep(new Date('2026-01-01'), new Date('2026-06-01'));

  expect(merged).toStrictEqual(new Date('2026-06-01'));
});

interface Toolbox {
  readonly format: (value: number) => string;
  readonly pattern: RegExp;
  readonly owners: ReadonlyMap<string, { readonly name: string; readonly city: string }>;
  readonly labels: ReadonlySet<string>;
  readonly ready: Promise<number>;
}

test('it replaces a function, a RegExp, a Map, a Set and a Promise whole', () => {
  const toolbox: Toolbox = {
    format: (value) => value.toFixed(1),
    pattern: /^tool-/u,
    owners: new Map([['wrench', { name: 'Ada', city: 'Hobart' }]]),
    labels: new Set(['steel']),
    ready: Promise.resolve(1),
  };

  const format = String;
  const pattern = /^kit-/u;

  const owners = new Map([['hammer', { name: 'Lin', city: 'Perth' }]]);
  const labels = new Set(['brass']);

  const ready = Promise.resolve(2);
  const merged = mergeDeep(toolbox, { format, pattern, owners, labels, ready });

  expect(merged).toStrictEqual({ format, pattern, owners, labels, ready });
});

test('it types a function, a RegExp, a Map, a Set and a Promise patch as the whole value', () => {
  expectTypeOf<{ owners: { size: number } }>().not.toExtend<PartialDeep<Toolbox>>();
  expectTypeOf<{ pattern: { source: string } }>().not.toExtend<PartialDeep<Toolbox>>();
  expectTypeOf<{ labels: { size: number } }>().not.toExtend<PartialDeep<Toolbox>>();
  expectTypeOf<{ ready: { catch: undefined } }>().not.toExtend<PartialDeep<Toolbox>>();
  expectTypeOf<{ format: { length: number } }>().not.toExtend<PartialDeep<Toolbox>>();
});

test('it merges a class instance at the root key by key and keeps its prototype', () => {
  const kettle = Object.assign(new RangeError('boiled over'), { color: 'teal', size: 12 });
  const merged = mergeDeep(kettle, { size: 14 });
  const prototype: unknown = Object.getPrototypeOf(merged);

  expect({
    prototype,
    color: merged.color,
    size: merged.size,
  }).toStrictEqual({ prototype: RangeError.prototype, color: 'teal', size: 14 });
});

test('it merges a nested class instance key by key', () => {
  const kettle = Object.assign(new RangeError('boiled over'), { color: 'teal', size: 12 });

  const merged = mergeDeep<{ kettle: { color: string; size: number } }>(
    { kettle },
    { kettle: { color: 'red' } },
  );

  const prototype: unknown = Object.getPrototypeOf(merged.kettle);

  expect({
    prototype,
    color: merged.kettle.color,
    size: merged.kettle.size,
  }).toStrictEqual({ prototype: RangeError.prototype, color: 'red', size: 12 });
});

interface Tea {
  kind: 'tea';
  leaves: number;
}

interface Coffee {
  kind: 'coffee';
  beans: string;
}

interface Cup {
  brew: Tea | Coffee;
  lid: { color: string; size: number } | undefined;
  name: string;
}

test('it refuses a patch that switches the member of a union', () => {
  expectTypeOf<{ brew: { kind: 'coffee' } }>().not.toExtend<PartialDeep<Cup>>();
});

test('it takes a patch of a key that every member of a union shares with one type', () => {
  expectTypeOf<{ name: string; brew: Record<string, never> }>().toExtend<PartialDeep<Cup>>();
});

test('it refuses a partial patch over a value that may be undefined', () => {
  expectTypeOf<{ lid: { color: string } }>().not.toExtend<PartialDeep<Cup>>();
});

test('it takes a whole value for a key that may be undefined', () => {
  expectTypeOf<{ lid: { color: string; size: number } }>().toExtend<PartialDeep<Cup>>();
});

test('it merges a shared key and a whole value at run time', () => {
  const base: Cup = { brew: { kind: 'tea', leaves: 3 }, lid: undefined, name: 'mug' };
  const merged = mergeDeep(base, { name: 'tall mug', lid: { color: 'red', size: 2 } });

  expect(merged).toStrictEqual({
    brew: { kind: 'tea', leaves: 3 },
    lid: { color: 'red', size: 2 },
    name: 'tall mug',
  });
});

interface Latte {
  kind: 'tea';
  leaves?: never;
  beans: string;
}

interface Lid {
  brew: Tea | Latte | undefined;
}

test('it refuses a whole member over a union that holds undefined', () => {
  expectTypeOf<{ brew: Latte }>().not.toExtend<PartialDeep<Lid>>();
});

test('it takes undefined, and refuses a partial patch, for a union that holds undefined', () => {
  expectTypeOf<{ brew: undefined }>().toExtend<PartialDeep<Lid>>();
  expectTypeOf<{ brew: { kind: 'tea' } }>().not.toExtend<PartialDeep<Lid>>();
});
