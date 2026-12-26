<div align="center">
  <h1>@zgeoff/kysely-bun-sqlite</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/kysely-bun-sqlite"><img src="https://img.shields.io/npm/v/@zgeoff/kysely-bun-sqlite" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>
</div>

**kysely-bun-sqlite** is the [Kysely](https://kysely.dev) dialect for `bun:sqlite` that Kysely
doesn't ship.

## Install

```sh
bun add @zgeoff/kysely-bun-sqlite kysely
```

## Usage

Open the database and set its pragmas yourself, then hand the handle over:

```ts
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';

const sqlite = new Database('library.db', { create: true });
const db = new Kysely<LibrarySchema>({ dialect: buildSQLiteDialect(sqlite) });

const titles = await db.selectFrom('books').select('title').execute();
```

Await `db.destroy()` before you close the SQLite handle. The driver waits for whoever holds the
connection to release it. The handle stays open.

```ts
await db.destroy();

sqlite.close();
```

To run SQLite off the main thread, give the worker a filename and any pragmas to run when it opens
the database.

```ts
import { buildWorkerSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';

const db = new Kysely<LibrarySchema>({
  dialect: buildWorkerSQLiteDialect({
    filename: 'library.db',
    onWorkerError: (error) => console.error('Lost SQLite worker', error),
    create: true,
    pragmas: ['PRAGMA journal_mode = WAL', 'PRAGMA foreign_keys = ON'],
  }),
});

try {
  const titles = await db.selectFrom('books').select('title').execute();
} finally {
  await db.destroy();
}
```

The worker opens one connection on the first query. Await `db.destroy()` to finish pending work,
close the database and stop the worker.

If you lose the worker or its connection, the driver calls `onWorkerError` once. The driver skips
the callback when a SQL statement fails or you shut down normally. If the worker exits unexpectedly,
check whether your last transaction committed before you open a new connection. The driver never
retries a statement.

## Features

- With `buildSQLiteDialect`, you own the handle. With `buildWorkerSQLiteDialect`, the worker owns
  it.
- **No silent `NULL`s:** bun:sqlite stores a `Date`, an object or `undefined` as `NULL` with no
  error. The driver throws a `TypeError` that names the type.
- **Typed rows:** rows come back through `toRows<R>()` from `@zgeoff/std`, so the driver needs no
  type assertion.
- **Reusable check:** `isSQLQueryBinding` is exported for a driver of your own.

`stream()` throws: the driver doesn't stream.
