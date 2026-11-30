// Each key of a path shape is either a key of the leaf, typed no narrower than the leaf gives it, or
// a child node: a plain object, never a function, whose keys follow the same rule.
export type PathShape<TShape, TLeaf> = {
  readonly [K in keyof TShape]: K extends keyof TLeaf
    ? TLeaf[K] extends TShape[K]
      ? TShape[K]
      : never
    : TShape[K] extends (...args: never[]) => unknown
      ? never
      : TShape[K] extends object
        ? PathShape<TShape[K], TLeaf>
        : never;
};

// A proxy whose every string key the leaf lacks opens a node one path segment deeper, so a caller
// can describe it with a recursive mapped type that no runtime check can prove. The PathShape
// bound keeps that type to what the proxy returns at run time.
export function buildPathProxy<TShape extends PathShape<TShape, TLeaf>, TLeaf extends object>(
  buildLeaf: TShape extends (...args: never[]) => unknown
    ? never
    : (path: readonly string[]) => TLeaf,
): TShape {
  return buildPathNode(buildLeaf, []) as TShape;
}

function buildPathNode(
  buildLeaf: (path: readonly string[]) => object,
  path: readonly string[],
): object {
  return new Proxy(buildLeaf(path), {
    get(target, key): unknown {
      if (typeof key !== 'string' || Reflect.has(target, key)) {
        return Reflect.get(target, key, target);
      }

      return buildPathNode(buildLeaf, [...path, key]);
    },
  });
}
