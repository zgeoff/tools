# 0002: Bearer tokens only

- Date: 2026-11-13
- Decided by: the owner
- Status: decided

## Decision

`@zgeoff/mcp-auth` issues only bearer access tokens, including when an otherwise valid token request
carries a `DPoP` header. The package omits DPoP fields from server metadata and rejects any access
token with a `cnf` claim.

## Why

- On 2026-11-13, the core never checked DPoP proofs on its routes. If the core accepted a bound
  token without checking the proof, anyone who stole the token could use it as a bearer token.
- Clients that send a DPoP proof can still connect because servers without DPoP support can issue
  bearer tokens under [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449).

## Rejected alternatives

| Option                                           | Why not                                                                                                                                                                       |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reject token requests that carry a `DPoP` header | Clients that always send the header could never connect.                                                                                                                      |
| Support DPoP on MCP requests                     | Developers would have to add proof checks to every protected route in every app. As of 2026-11-13, the hosted MCP clients that connect to these apps supported bearer tokens. |
