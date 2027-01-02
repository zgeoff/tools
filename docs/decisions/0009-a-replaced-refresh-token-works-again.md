# 0009: A replaced refresh token works again

- Date: 2027-01-02
- Decided by: the owner
- Status: decided

## Decision

In `@zgeoff/mcp-auth`, a replaced refresh token that hasn't expired works again until a refresh
token issued after it is used. Each successful refresh ends the grant's other unused refresh tokens.
A refused token never ends the grant. An access token lasts 24 hours.

## Why

- Many programs on a machine share one sign-in. One that can read the sign-in but not save it, such
  as Claude Code in a read-only sandbox, refreshes and loses the new token. The others still hold
  the replaced one.
- Claude Code deletes the shared sign-in when the server refuses its token (reproduced with 2.1.358,
  2027-01). Refusing the token without ending the grant still signs every program out.

OAuth 2.1 advises a server to end the grant when a replaced token comes back, because the token may
be stolen. This decision departs from that advice because each server has one owner and sits on a
private network or behind a login.

## Accepted risks

- A copied access token works for up to 24 hours, unless the owner revokes the grant.
- A copied refresh token works for up to 30 days while its replacement is unused. A thief who
  refreshes twice locks the owner out. The owner then signs in again and revokes the old grant.
- A program that refreshes from its own unsaved tokens can make the saved token stop working. Claude
  Code rereads the saved sign-in before each refresh (checked 2027-01).

## Rejected alternatives

| Option                                      | Why not                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Repeat the first answer for longer          | It fails once the time runs out, and it keeps repeating an access token that has expired.         |
| Keep one refresh token and never replace it | The MCP specification requires a server to rotate the refresh tokens of public clients (2027-01). |
| End the grant when a replaced token is used | Every program that shares the sign-in has to sign in again.                                       |
