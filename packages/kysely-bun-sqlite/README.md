<div align="center">
  <h1>@zgeoff/kysely-bun-sqlite</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/kysely-bun-sqlite"><img src="https://img.shields.io/npm/v/@zgeoff/kysely-bun-sqlite" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/std-typed-helpers.md#torows">Typed rows</a>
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

Close the handle yourself, after `db.destroy()` resolves:

```ts
await db.destroy();

sqlite.close();
```

## Features

- **Your handle:** the dialect never opens or closes the database, so the pragmas stay yours.
- **No silent `NULL`s:** bun:sqlite stores a `Date`, an object or `undefined` as `NULL` with no
  error. The driver throws a `TypeError` that names the type.
- **[Typed rows](../../docs/architecture/std-typed-helpers.md#torows):** rows come back through
  `toRows<R>()` from `@zgeoff/std`, so the driver needs no type assertion.
- **Reusable check:** `isSQLQueryBinding` is exported for a driver of your own.

`stream()` throws: the driver doesn't stream.
