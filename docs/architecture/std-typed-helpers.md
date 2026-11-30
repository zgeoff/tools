# std typed helpers

The typed helpers are the helpers in `@zgeoff/std` that each hold at most the one type assertion
that their job needs (`pick` holds none), as the
[Typed helpers](../../packages/std/README.md#typed-helpers) section of the package README states.
The assertion is a plain `as`, and the oxlint config of the tools repo turns the assertion rule off
for these files only. Each helper's type claims no more than its run time gives, with two kinds of
exception. A brand and xstate's `types` value exist only in types, so no value can contradict them.
A type that the caller names, as with `toRows` and `buildPathProxy`, is the caller's claim about
values it vouches for, and the helper cannot check it. Where a type can tell a bad input apart, the
helper's type refuses it; where only the run time can, as with `toExactOptional`, the helper throws.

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
through to the node, so no path segment can take an inherited name. Any other string key opens a
node one segment deeper. A symbol key, such as `Symbol.toPrimitive`, always reads through to the
node. A getter that reads through runs with the node as `this`.

Pass the shape, such as a recursive mapped type over an API contract, and the leaf type as the two
type arguments. The helper asserts the shape with its one `as`, since no check at run time can prove
it. The `PathShape` bound refuses a shape with a key the proxy cannot return: a leaf key typed
narrower than the leaf types it, or a child key typed as a function or as a value that is not an
object. A shape that is itself a function is refused too.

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
time. A function, a `Date`, a `RegExp` and a `Promise` keep their own type.

```ts
import { toReadonlyDeep } from '@zgeoff/std';

const config = toReadonlyDeep(parseConfig(text));
```
