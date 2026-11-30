import { expect, expectTypeOf, test } from 'bun:test';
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

test('it returns a generic shape inside a generic function', () => {
  type Tree<T> = T extends string ? Leaf : { readonly [K in keyof T]: Tree<T[K]> } & Leaf;

  const buildTree = <T extends object>(): Tree<T> =>
    buildPathProxy<Tree<T>, Leaf>((path) => ({ path }));

  expectTypeOf(buildTree<{ drinks: { tea: string } }>().drinks.tea).toEqualTypeOf<Leaf>();
});

test('it types the result as never for a root shape that is a function', () => {
  expectTypeOf(buildPathProxy<() => number, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a shape that types a node as a function', () => {
  interface Counter {
    readonly count: () => number;
  }

  expectTypeOf(buildPathProxy<Counter, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a shape that types a node as a value that is not an object', () => {
  interface Counter {
    readonly count: number;
  }

  expectTypeOf(buildPathProxy<Counter, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a shape that types a leaf key narrower than the leaf gives it', () => {
  interface Root {
    readonly path: readonly ['root'];
  }

  expectTypeOf(buildPathProxy<Root, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a union shape with one member the proxy cannot return', () => {
  type Shape = { readonly item: Leaf } | { readonly item: number };

  expectTypeOf(buildPathProxy<Shape, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a union member whose child a primitive also fits', () => {
  interface Good {
    readonly item: Leaf;
  }

  type Shape = Good | (Good & { readonly item: number });

  expectTypeOf(buildPathProxy<Shape, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a child union with a member a primitive also fits', () => {
  interface Good {
    readonly item: Leaf;
  }

  interface Root {
    readonly child: Good | (Good & { readonly item: number });
  }

  expectTypeOf(buildPathProxy<Root, Leaf>((path) => ({ path }))).toBeNever();
});

test('it returns a union shape whose every member the proxy can return', () => {
  type Shape = { readonly tea: Leaf } | { readonly coffee: Leaf };

  expectTypeOf(buildPathProxy<Shape, Leaf>((path) => ({ path }))).toEqualTypeOf<Shape>();
});

test('it types the result as never for a shape that types __proto__ as a child', () => {
  interface Linked {
    readonly __proto__: Leaf;
  }

  expectTypeOf(buildPathProxy<Linked, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a shape with a symbol key the leaf lacks', () => {
  interface Tagged {
    readonly [Symbol.iterator]: Leaf;
  }

  expectTypeOf(buildPathProxy<Tagged, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a shape that types an inherited name as a child', () => {
  interface Printable {
    readonly toString: Leaf;
  }

  expectTypeOf(buildPathProxy<Printable, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a root shape that is not an object', () => {
  expectTypeOf(buildPathProxy<number, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a shape that types a node as a constructor', () => {
  interface Factory {
    readonly make: new () => Leaf;
  }

  expectTypeOf(buildPathProxy<Factory, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never for a root shape that is a constructor', () => {
  expectTypeOf(buildPathProxy<new () => Leaf, Leaf>((path) => ({ path }))).toBeNever();
});

test('it types the result as never when the caller names no shape', () => {
  expectTypeOf(buildPathProxy((path) => ({ path }))).toBeNever();
});
