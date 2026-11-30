# std typed helpers

The typed helpers are the helpers in `@zgeoff/std` that each hold at most the one type assertion
that their job needs (`pick` holds none), as the
[Typed helpers](../../packages/std/README.md#typed-helpers) section of the package README states.
The assertion is a plain `as`, and the oxlint config of the tools repo turns the assertion rule off
for these files only. A helper's type claims only what its run time gives, and each helper takes the
inputs for which that holds.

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

## `toExactOptional`

Returns a copy of an object without the keys whose value is `undefined`, typed as
`ExactOptional<T>`. The copy holds the own enumerable keys and the prototype of the input, so the
methods and accessors of a class instance stay. A class that keeps state in `#private` fields cannot
be copied, since the copy holds none of them.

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
