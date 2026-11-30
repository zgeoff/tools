import { expect, expectTypeOf, test } from 'bun:test';
import type { PathShape } from './build-path-proxy.ts';
import { buildPathProxy } from './build-path-proxy.ts';

interface Leaf {
  readonly path: readonly string[];
}

interface Menu {
  readonly path: readonly string[];
  readonly drinks: {
    readonly path: readonly string[];
    readonly tea: { readonly path: readonly string[] };
  };
}

test('it returns the value of a key the leaf holds', () => {
  const menu = buildPathProxy<Menu, Leaf>((path) => ({ path }));

  expect(menu.path).toStrictEqual([]);
});

test('it opens a node one segment deeper for a key the leaf lacks', () => {
  const menu = buildPathProxy<Menu, Leaf>((path) => ({ path }));

  expect(menu.drinks.path).toStrictEqual(['drinks']);
});

test('it hands the leaf builder every segment of a deep path in order', () => {
  const paths: (readonly string[])[] = [];

  const menu = buildPathProxy<Menu, Leaf>((path) => {
    paths.push(path);

    return { path };
  });

  const teaPath = menu.drinks.tea.path;

  expect({ teaPath, paths }).toStrictEqual({
    teaPath: ['drinks', 'tea'],
    paths: [[], ['drinks'], ['drinks', 'tea']],
  });
});

test('it reads a symbol key the leaf holds through to the leaf', () => {
  const label = Symbol('label');
  const menu = buildPathProxy<Menu, Leaf>((path) => ({ path, [label]: 'menu' }));

  expect(Reflect.get(menu, label)).toBe('menu');
});

test('it runs a symbol getter of the leaf with the leaf as this', () => {
  const leaf = {
    path: [],
    get [Symbol.toPrimitive]() {
      return this === leaf ? () => 'leaf' : undefined;
    },
  };

  const menu = buildPathProxy<Menu, Leaf>(() => leaf);

  expect(Reflect.get(menu, Symbol.toPrimitive)).toBeFunction();
});

test('it reads a key the leaf inherits through to the leaf, so no segment takes that name', () => {
  const menu = buildPathProxy<Menu, Leaf>((path) => ({ path }));

  expect(Reflect.get(menu, 'toString')).toBe(Reflect.get(Object.prototype, 'toString'));
});

test('it returns the shape the caller names', () => {
  expectTypeOf(buildPathProxy<Menu, Leaf>((path) => ({ path }))).toEqualTypeOf<Menu>();
});

test('it refuses a root shape that is a function', () => {
  expectTypeOf<Parameters<typeof buildPathProxy<() => number, Leaf>>[0]>().toBeNever();
});

test('it refuses a shape that types a node as a function', () => {
  interface Counter {
    readonly count: () => number;
  }

  expectTypeOf<Counter>().not.toExtend<PathShape<Counter, Leaf>>();
});

test('it refuses a shape that types a node as a value that is not an object', () => {
  interface Counter {
    readonly count: number;
  }

  expectTypeOf<Counter>().not.toExtend<PathShape<Counter, Leaf>>();
});

test('it refuses a shape that types a leaf key narrower than the leaf gives it', () => {
  interface Root {
    readonly path: readonly ['root'];
  }

  expectTypeOf<Root>().not.toExtend<PathShape<Root, Leaf>>();
});
