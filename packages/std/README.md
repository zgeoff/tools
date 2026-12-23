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

**std** is the small TypeScript helpers my repos kept writing twice, with no dependencies.

## Install

```sh
bun add @zgeoff/std
```

## Usage

Narrow what comes from outside:

```ts
import { isOneOf, isRecord } from '@zgeoff/std';

isRecord(JSON.parse(text)); // true for a JSON object, false for an array or null
isRecord(new Date()); // true
isOneOf(input, ['small', 'large'] as const); // narrows input to 'small' | 'large'
```

Shape objects:

```ts
import { mergeDeep, pick, toExactOptional } from '@zgeoff/std';

pick(order, ['id', 'total']); // { id, total }
mergeDeep(defaultSettings, { theme: { size: 14 } }); // the defaults, with one size changed
toExactOptional({ label: undefined, retries: 3 }); // { retries: 3 }, fits { label?: string }
```

Make one type claim, so your code makes none:

```ts
import { machineTypes, toReadonlyDeep, toRows, toTagged } from '@zgeoff/std';

toRows<Plant>(statement.all()); // Plant[]
toTagged<OrderID>(crypto.randomUUID()); // a type-fest Tagged<string, 'OrderID'>
toReadonlyDeep(parseConfig(text)); // ReadonlyDeep<Config>
setup({ types: machineTypes<{ events: { type: 'open' } }>() }); // xstate types, with no cast
```

Turn a promise's failure into a value, then branch on its `status` with an `if`:

```ts
import { toSettledResult } from '@zgeoff/std';

const result = await toSettledResult(readConfig(path));
// { status: 'fulfilled', value: config } or { status: 'rejected', reason: error }
```

Start work that nothing awaits. At shutdown, `stop` aborts the work's signal, then waits for the
work up to a time limit:

```ts
import { createBackgroundWork, ignoreRejection } from '@zgeoff/std';

const background = createBackgroundWork({
  onError: (error, label) => logger.error('{label} failed: {error}', { label, error }),
});

background.run('renew the leases', (signal) => renewUntilStopped(leases, signal));
await background.stop(5000); // { unfinished: [] }, or { unfinished: ['renew the leases'] }

// marks a rejection as handled, for a failure that does not matter
ignoreRejection(response.body?.cancel(), 'the caller already has the error that ended the read');
```

Build a nested mock from paths:

```ts
import { buildPathProxy } from '@zgeoff/std';

const client = buildPathProxy<MockClient, MockLeaf>((path) => ({ handler: buildHandler(path) }));
const handler = client.orders.list.handler; // built for ['orders', 'list']
```

Wait on events, with no sleep loop:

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

Read, write and lock files:

```ts
import { readOptionalText, writeStdout } from '@zgeoff/std';
import { withFileLock } from '@zgeoff/std/with-file-lock';

await readOptionalText('lefthook.yml'); // the text, or undefined when it doesn't exist

writeStdout('cleared: prose\n'); // writes exactly this, and adds no newline

// { kind: 'ran', value } or { kind: 'busy', holder }, on Linux, macOS and Windows
await withFileLock('.cache/build.lock', () => Promise.resolve(build()));
```

## Documentation

See the [project docs](../../docs/README.md).
