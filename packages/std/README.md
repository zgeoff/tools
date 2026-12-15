<div align="center">
  <h1>@zgeoff/std</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/std"><img src="https://img.shields.io/npm/v/@zgeoff/std" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> 
  </p>
</div>

With **std**, you can reuse small TypeScript helpers I kept duplicating across my repos. The
package has no dependencies.

## Install

```sh
bun add @zgeoff/std
```

## Usage

Narrow the types of values from outside your code.

```ts
import { isOneOf, isRecord } from '@zgeoff/std';

isRecord(JSON.parse(text)); // true for a JSON object, false for an array or null
isRecord(new Date()); // true
isOneOf(input, ['small', 'large'] as const); // narrows input to 'small' | 'large'
```

Pick object keys, merge nested objects and omit keys with `undefined` values.

```ts
import { mergeDeep, pick, toExactOptional } from '@zgeoff/std';

pick(order, ['id', 'total']); // { id, total }
mergeDeep(defaultSettings, { theme: { size: 14 } }); // the defaults, with one size changed
toExactOptional({ label: undefined, retries: 3 }); // { retries: 3 }, fits { label?: string }
```

Use these helpers to keep type assertions out of your calling code.

```ts
import { machineTypes, toReadonlyDeep, toRows, toTagged } from '@zgeoff/std';

toRows<Plant>(statement.all()); // Plant[]
toTagged<OrderID>(crypto.randomUUID()); // a type-fest Tagged<string, 'OrderID'>
toReadonlyDeep(parseConfig(text)); // ReadonlyDeep<Config>
setup({ types: machineTypes<{ events: { type: 'open' } }>() }); // xstate types, with no cast
```

Build a nested mock from paths.

```ts
import { buildPathProxy } from '@zgeoff/std';

const client = buildPathProxy<MockClient, MockLeaf>((path) => ({ handler: buildHandler(path) }));
const handler = client.orders.list.handler; // built for ['orders', 'list']
```

Wait for events without a sleep loop.

```ts
import { systemClock, waitUntil } from '@zgeoff/std';

await waitUntil({
  read: () => readJob(jobID),
  isDone: (job) => job.status === 'finished',
  onChange: (wake) => jobEvents.subscribe(jobID, wake),
  clock: systemClock,
  deadlineMs: systemClock.now() + 30_000,
}); // { done: true, value: job } or { done: false }
```

Read files, lock files and write to standard output.

```ts
import { readOptionalText, writeStdout } from '@zgeoff/std';
import { withFileLock } from '@zgeoff/std/with-file-lock';

await readOptionalText('lefthook.yml'); // the text, or undefined when it doesn't exist

writeStdout('cleared: prose\n'); // writes exactly this, and adds no newline

// { kind: 'ran', value } or { kind: 'busy', holder }
await withFileLock('.cache/build.lock', () => Promise.resolve(build()));
```

## Documentation

See the [project docs](../../docs/README.md).
