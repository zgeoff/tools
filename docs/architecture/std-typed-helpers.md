# std typed helpers

Each typed helper in `@zgeoff/std` holds at most the one type assertion its job needs, and `pick`
holds none, as in the [Typed helpers](../../packages/std/README.md#typed-helpers) section of the
package README. The assertion is a plain `as`, and the tools repo's oxlint config turns the
assertion rule off for these files only. Nothing in a helper's type goes beyond what the helper does
at run time, except in these cases:

- A brand and xstate's `types` value exist only in types, so no value can contradict them.
- With `toRows` and `buildPathProxy`, the caller names the type and vouches that the values match
  it, and no check at run time can prove that. Where the shape is concrete, `buildPathProxy` also
  checks at compile time that the proxy can return it.
- `toExactOptional` cannot detect a class instance given a `null` prototype, as
  [its section](#toexactoptional) explains.

When TypeScript can tell a bad input apart by its type, the call fails the type check, with one
exception: a call to `buildPathProxy` with a bad shape still compiles, and its result is typed
`never`. When only a check at run time can tell a bad input apart, as with `toExactOptional`, the
helper throws, except on a class instance given a `null` prototype.

## `machineTypes`

Returns the `types` value of an xstate `setup()` or `createMachine()` call. xstate reads `types`
only at compile time, and its documentation fills it with `{} as X`. The type argument names only
the keys xstate reads from `types`, such as `context`, `events`, `input` and `actors`, so a key
outside that set fails the type check. A key left out keeps xstate's default.

```ts
import { machineTypes } from '@zgeoff/std';
import { setup } from 'xstate';

const doorMachine = setup({
  types: machineTypes<{ context: { opens: number }; events: { type: 'open' } }>(),
}).createMachine({ context: { opens: 0 } });
```

## `pick`

Returns a copy of an object with only the listed keys, typed as `Partial<Pick<T, K>>`. A listed key
that the object lacks stays out of the copy, so an optional key never holds an explicit `undefined`,
and a key list typed as a union can hold fewer keys than the union names, so each picked key is
optional. The copy defines each key as an own property, so a `__proto__` key stays an own key and
the copy keeps the plain prototype. `pick` holds no assertion.

```ts
import { pick } from '@zgeoff/std';

const summary = pick(order, ['id', 'total']);
```

## `mergeDeep`

Merges a deep partial of an object over the whole object and returns a new object of the same type.
A plain object in the patch merges key by key over an object in the base, at the root or nested, and
the result keeps the base object's prototype, so a class instance stays one. An array, a function, a
`Date`, a `RegExp`, a `Map`, a `Set` or a `Promise` replaces the base value whole. The base and the
patch stay untouched. The `PartialDeep<T>` type describes the patch:

- For one object type, the patch is a deep partial of it.
- For a union of object types, the patch holds only the keys whose type is the same in every member.
  A patch that would switch the member, such as `{ kind: 'coffee' }` over a tea, is refused, since
  the merge would leave the keys of the old member in the result.
- For a union that also holds another kind of value, such as `undefined`, the patch is a whole
  value, since a patch merged over `undefined` replaces it.

```ts
import { mergeDeep } from '@zgeoff/std';

const settings = mergeDeep(defaultSettings, { theme: { size: 14 } });
```

## `buildPathProxy`

Builds a proxy whose nodes each stand for a path. Each node is the object that `buildLeaf` returns
for its path. A string key that the node holds, as its own or inherited like `toString`, reads
through to the node. At run time, a leaf with a `null` prototype lets a path segment take an
inherited name. Any other string key opens a node one segment deeper. A symbol key, such as
`Symbol.toPrimitive`, always reads through to the node. A getter that reads through runs with the
node as `this`.

Pass the shape, such as a recursive mapped type over an API contract, and the leaf type as the two
type arguments. The helper asserts the shape with its one `as`, since no check at run time can prove
it. The return type is `never` for a shape that the proxy cannot return:

- a root that is a function, a constructor or not an object;
- a key that the leaf holds, its inherited names included, typed narrower than the leaf types it;
- any other key that is a symbol, or that is typed as a function, a constructor or a value that is
  not an object;
- a union with any member that breaks these rules.

The type check fails when you read a key of a `never` result, but the call still returns a proxy at
run time. Assigning the `never` to a variable typed with the shape passes, so read the result once
in a test. A call with no type arguments returns `never`.

TypeScript checks the shape only once it is concrete. Inside a generic function, the return type of
`buildPathProxy` stays unresolved. When that function declares the shape as its own return type, no
caller gets the check, so call `buildPathProxy` in a test with its type arguments filled in. When
the function lets TypeScript infer its return type, each caller with a concrete shape gets the
check.

The type check treats a segment named after a member of Object, such as `toString`, as that
inherited member, even for a leaf with a `null` prototype. So it refuses such a segment typed
narrower than the member, such as a child node, and accepts one typed as broadly as `object`. The
helper checks the shape in its return type because TypeScript checks a bound before it resolves the
shape, so a bound would refuse a valid generic shape.

```ts
import { buildPathProxy } from '@zgeoff/std';

const client = buildPathProxy<MockClient, MockLeaf>((path) => ({ handler: buildHandler(path) }));
client.orders.list.handler; // built for the path ['orders', 'list']
```

## `toExactOptional`

Returns a copy of an object without the keys whose value is `undefined`, typed as
`ExactOptional<T>`. The copy holds the own keys of the input and its prototype, `Object.prototype`
or `null`. Pass only a plain object. The helper throws a `TypeError` for a class instance or any
object with another prototype, since a copy would hold none of its `#private` fields, and no type
can tell such an object from a plain one. It also throws when it would drop a key whose name the
prototype holds, such as an undefined `toString`, since the copy would then show the prototype's
member. One input gets past that check: a class instance later given a `null` prototype, whose copy
lacks its `#private` fields. Build the input as an object literal or with `JSON.parse`.

```ts
import { toExactOptional } from '@zgeoff/std';

const options: { label?: string; retries: number } = toExactOptional({ label, retries: 3 });
```

## `toRows`

Returns rows that a database handed back untyped, typed as the row type that the caller names.
Kysely's driver interface has each driver return its rows that way, and the caller claims the type,
so this helper is the one place the claim sits.

```ts
import { toRows } from '@zgeoff/std';

const plants = toRows<Plant>(statement.all());
```

## `toTagged`

Returns a string, number or bigint typed as a tagged type, such as type-fest's
`Tagged<string, 'OrderID'>`. It takes the untagged base type and refuses a type that carries no tag,
such as a literal union, so it never narrows a value to a set of literals.

```ts
import { toTagged } from '@zgeoff/std';
import type { Tagged } from 'type-fest';

type OrderID = Tagged<string, 'OrderID'>;

const orderID = toTagged<OrderID>(crypto.randomUUID());
```

## `toReadonlyDeep`

Returns a value unchanged, typed as `ReadonlyDeep<T>`: every nested key readonly, an array as a
readonly array, a `Map` as a `ReadonlyMap` and a `Set` as a `ReadonlySet`. It freezes nothing at run
time, and the type only takes away writes, so it claims nothing that the value lacks. A function, a
`Date`, a `RegExp` and a `Promise` keep their own type.

```ts
import { toReadonlyDeep } from '@zgeoff/std';

const config = toReadonlyDeep(parseConfig(text));
```
