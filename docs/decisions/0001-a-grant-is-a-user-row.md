# 0001: A grant is a user row

- Date: 2026-11-13
- Decided by: the owner
- Status: decided

## Decision

`@zgeoff/mcp-auth` stores each browser sign-in grant as its own row in the better-auth `user` table.
It links every access token, refresh token and session for the grant to that row with
`ON DELETE CASCADE`. To revoke a grant, delete its user row.

## Why

- Better-auth consumes the refresh token and issues new tokens outside a shared transaction (checked
  2026-11). The grant must end even if revocation commits between those steps.
- If you delete the user row from a second SQLite connection at any point during refresh, no tokens
  remain for the grant (token endpoint test, 2026-11). The database rejects new tokens for a deleted
  user row.
- You revoke every token and session for a grant through one code path.

## Rejected alternatives

| Option                                                                                | Why not                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delete token rows by authorization code ID.                                           | New tokens from a refresh in progress can survive the delete, as the token endpoint test showed.                                                                                              |
| Keep a table of revoked grants and use insert triggers to reject new tokens for them. | To prevent a refresh from issuing tokens after revocation, each app would need a table and two triggers. Developers would need a second code path to record revocation wherever a grant ends. |
| Share one owner `user` row across every grant.                                        | Deleting the shared row revokes every grant at once.                                                                                                                                          |
