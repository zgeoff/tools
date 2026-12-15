# 0003: The core shares the app's Kysely

- Date: 2026-11-14
- Decided by: the owner
- Status: decided

## Decision

Pass the app's Kysely instance to the auth server and admin interface when the app uses Kysely on
the same SQLite connection as the auth core. The auth core uses the shared Kysely for every
statement and transaction. Pass a Bun SQLite connection directly only when no other Kysely uses the
connection.

## Why

- Each Kysely instance holds its own driver lock (checked 2026-11). If the app and auth core use
  separate instances on one connection, the auth core can write inside an app transaction while the
  app waits for I/O.
- Rolling back the app transaction let a revoked access token pass verification and a refresh token
  work again (impz setup test, 2026-11).
- When the app and the auth core share one lock, the auth core waits for the app's transaction to
  finish before running its statements.

## Rejected alternatives

| Option                                             | Why not                                                                                |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A second connection with `busy_timeout`            | A waiting write blocks the only JavaScript thread until the timeout (checked 2026-11). |
| Move the auth tables to a separate SQLite database | Share Kysely to use one lock and keep the app's storage layout.                        |
