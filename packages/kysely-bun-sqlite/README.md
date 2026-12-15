<div align="center">
  <h1>@zgeoff/kysely-bun-sqlite</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/kysely-bun-sqlite"><img src="https://img.shields.io/npm/v/@zgeoff/kysely-bun-sqlite" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>
</div>

**kysely-bun-sqlite** supplies the dialect you need to query `bun:sqlite` with
[Kysely](https://kysely.dev). Kysely ships without a dialect for `bun:sqlite`.

## Install

```sh
bun add @zgeoff/kysely-bun-sqlite kysely
```

## Usage

Open the database and set its pragmas. Pass the database handle to `buildSQLiteDialect`.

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

## Features

- **Your handle:** you control the pragmas because you open and close the database yourself.
- **No silent `NULL`s:** `bun:sqlite` stores a `Date`, an object or `undefined` as `NULL` without
  an error. The driver throws a `TypeError` with the type.
- **Typed rows:** the driver uses `toRows<R>()` from `@zgeoff/std` to return rows without a type
  assertion.
- **Reusable check:** import `isSQLQueryBinding` to use the same check in your own driver.

The driver doesn't support streaming and throws if you call `stream()`.
