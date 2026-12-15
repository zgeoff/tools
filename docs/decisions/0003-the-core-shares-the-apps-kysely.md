# 0003: The core shares the app's Kysely

- Date: 2026-11-14
- Decided by: the owner
- Status: decided

## Decision

Pass the app's Kysely instance to the auth server and admin interface when the app uses Kysely on
the same SQLite connection as the auth core. The auth core uses the shared Kysely for every
statement and transaction. Pass a Bun SQLite connection directly only when no other Kysely uses the
connection.

See [auth server setup](../../packages/mcp-auth/README.md#usage).

## Why

- Each Kysely instance has its own driver lock. If the app and the auth core use separate instances
  on one connection, the auth core can write inside an app transaction while the app waits for I/O.
  The app can undo a token revocation or refresh by rolling back its transaction. A revoked access
  token can still pass verification, and an old refresh token can work again.
- When the app and the auth core share one lock, the auth core waits for the app's transaction to
  finish before running its statements.

## Rejected alternatives

| Option                                             | Why not                                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| A second connection with `busy_timeout`            | A waiting write blocks the process's only JavaScript thread until the timeout. |
| Move the auth tables to a separate SQLite database | Share Kysely to solve the lock problem and keep the app's storage layout.      |
