# 0001: A grant is a user row

- Date: 2026-11-13
- Decided by: the owner
- Status: decided

## Decision

`@zgeoff/mcp-auth` stores each browser sign-in grant as its own row in the better-auth `user` table.
It links every access token, refresh token and session for the grant to that row with `ON DELETE CASCADE`.
To revoke a grant, delete its user row.

## Why

- better-auth consumes the old refresh token and issues new tokens outside a shared transaction.
  The grant must end even if revocation commits between those steps.
- In the token endpoint test recorded on 2026-11-13, deleting the user row from a second SQLite
  connection left no tokens for the grant, regardless of when the delete ran during refresh. The
  database rejects new tokens for a deleted user row.
- Reuse the same delete wherever a grant ends because it removes every token and session for the
  grant.

## Rejected alternatives

| Option | Why not |
| --- | --- |
| Delete token rows by authorization code ID. | The token endpoint test showed that new tokens from a refresh in progress can survive the delete. |
| Keep a table of revoked grants and use insert triggers to reject new tokens for them. | Each app would need a table and two triggers to close the race. Every way of ending a grant would need a second code path to record the revocation. |
| Share one owner `user` row across every grant. | Deleting the shared row revokes every grant at once. |
