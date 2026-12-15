# 0001: A grant is a user row

- Date: 2026-11-13
- Decided by: the owner
- Status: decided

## Decision

`@zgeoff/mcp-auth` stores each browser sign-in grant as its own row in the better-auth `user` table.
It links every access token, refresh token and session for the grant to that row with
`ON DELETE CASCADE`. To revoke a grant, delete its user row.

MCP Auth refuses to start unless SQLite enforces foreign keys and the token and session tables
have cascading references to the user row. These checks ensure that deleting the user row revokes
every token and session.

## Why

- On 2026-11-13, better-auth consumed the old refresh token and issued new tokens outside a shared
  transaction. The grant must end even if revocation commits between those steps.
- Deleting the user row from a second SQLite connection left no tokens for the grant, regardless of
  when the row was deleted during refresh (token endpoint test recorded on 2026-11-13). The database
  rejects new tokens for a deleted user row.
- You revoke every token and session for a grant through one code path.

## Rejected alternatives

| Option                                                                                | Why not                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delete token rows by authorization code ID.                                           | New tokens from a refresh in progress can survive the delete, as the token endpoint test showed.                                                                                              |
| Keep a table of revoked grants and use insert triggers to reject new tokens for them. | To prevent a refresh from issuing tokens after revocation, each app would need a table and two triggers. Developers would need a second code path to record revocation wherever a grant ends. |
| Share one owner `user` row across every grant.                                        | Deleting the shared row revokes every grant at once.                                                                                                                                          |
