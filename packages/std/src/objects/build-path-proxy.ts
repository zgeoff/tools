// The members that every plain object inherits at run time, the ones lib.d.ts leaves off Object
// included.
type InheritedMembers = typeof Object.prototype & {
  readonly __proto__: unknown;
  readonly __defineGetter__: unknown;
  readonly __defineSetter__: unknown;
  readonly __lookupGetter__: unknown;
  readonly __lookupSetter__: unknown;
};

type ReadThrough<TLeaf> = Omit<InheritedMembers, keyof TLeaf> & TLeaf;

// A node is an object, so a type that a function, a constructor or a primitive also fits, such as
// `Leaf & number`, claims more than the proxy gives.
type NotNode =
  | ((...args: never[]) => unknown)
  | (abstract new (...args: never[]) => unknown)
  | string
  | number
  | bigint
  | boolean
  | symbol
  | null
  | undefined;

type IsNode<T> = [Extract<T, NotNode>] extends [never]
  ? [T] extends [object]
    ? true
    : false
  : false;

// The members of a node type that the proxy cannot return, each checked on its own, since a bad
// member that is a subtype of a good one passes a check of the whole union. A member's key is a key
// the leaf reads through, typed no narrower than the leaf, or a string key of a good child node.
type BadNodes<TNode, TLeaf> = TNode extends unknown
  ? IsNode<TNode> extends true
    ? [TNode] extends [
        {
          readonly [K in keyof TNode]: K extends keyof ReadThrough<TLeaf>
            ? ReadThrough<TLeaf>[K] extends TNode[K]
              ? TNode[K]
              : never
            : K extends string
              ? [BadNodes<TNode[K], TLeaf>] extends [never]
                ? TNode[K]
                : never
              : never;
        },
      ]
      ? never
      : TNode
    : TNode
  : never;

// The shape, or never when the proxy cannot return it. A bound on TShape would refuse a valid
// generic shape, since TypeScript checks a bound before it resolves the shape.
export type CheckedPathShape<TShape, TLeaf> = [BadNodes<TShape, TLeaf>] extends [never]
  ? TShape
  : never;

// A proxy whose every string key the leaf lacks opens a node one path segment deeper, so a caller
// can describe it with a recursive mapped type that no runtime check can prove. The return type is
// never for a shape the proxy cannot return, so the first key a caller reads fails the type check.
export function buildPathProxy<TShape, TLeaf extends object>(
  buildLeaf: (path: readonly string[]) => TLeaf,
): CheckedPathShape<TShape, TLeaf> {
  return buildPathNode(buildLeaf, []) as CheckedPathShape<TShape, TLeaf>;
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
