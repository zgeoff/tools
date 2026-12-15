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

- On 2026-11-14, each Kysely instance held its own driver lock. When the app and auth core used
  separate instances on one connection, the auth core could write inside an app transaction while
  the app waited for I/O.
- In a test using impz's setup on 2026-11-14, the app rolled back its transaction. The rollback let
  a revoked access token pass verification and an old refresh token work again.
- When the app and the auth core share one lock, the auth core waits for the app's transaction to
  finish before running its statements.

## Rejected alternatives

| Option                                             | Why not                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A second connection with `busy_timeout`            | On 2026-11-14, a waiting write blocked the only JavaScript thread until the timeout. |
| Move the auth tables to a separate SQLite database | Share Kysely to use one lock and keep the app's storage layout.                      |
