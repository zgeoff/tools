<div align="center">
  <h1>@zgeoff/mcp-auth</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/mcp-auth"><img src="https://img.shields.io/npm/v/@zgeoff/mcp-auth" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> •
    <a href="../../docs/architecture/mcp-auth.md">How it works</a>
  </p>
</div>

**mcp-auth** is the OAuth server that lets a hosted MCP client, such as a Claude.ai connector, into
an app's `/mcp` route, with passkey sign-in for the owner.

atc, boxxy, pepys and impz share it. Each app brings its own scopes, paths, tables and grant limits.

## Install

```sh
bun add @zgeoff/mcp-auth kysely
```

It needs Bun. Elysia 2 is an optional peer, for the adapter.

## Usage

Open the server once at start, on a `bun:sqlite` connection you own. When your own Kysely runs on
that connection, pass the Kysely as `database`, so both share one driver lock:

```ts
import { DEFAULT_PATHS, openMCPAuth } from '@zgeoff/mcp-auth';

const auth = await openMCPAuth({
  database: sqlite,
  origin: 'https://app.example.com',
  productName: 'app',
  scopes: ['read', 'write'],
  paths: DEFAULT_PATHS,
  tables: { passkey: 'app_passkey', enrollmentToken: 'app_enrollment_token' },
  clock: { now: () => Date.now() },
  security: { record: (event) => console.log(event) },
  onGrantRevoked: (grantID) => closeStreamsOf(grantID),
});

const access = await auth.verify(bearerToken);
```

Serve it from Elysia:

```ts
import { createMCPHTTPApp } from '@zgeoff/mcp-auth/elysia';

app.use(
  createMCPHTTPApp({
    auth,
    hosts: new Set(['app.example.com']),
    origins: new Set(['https://app.example.com']),
    readRequester,
    security: { record: (event) => console.log(event) },
    mcp: { fetch: (request, access) => mcpHandler.fetch(request, access) },
    besidePrefix: '/api',
  }),
);
```

Give a CI job a service client. Show the secret once, and put only the digest in the service-token
file:

```ts
import { mintServiceSecret } from '@zgeoff/mcp-auth';

const minted = mintServiceSecret(); // { secret, digest }
```

## Features

- **[OAuth with PKCE](../../docs/architecture/mcp-auth.md#grants):** for clients the owner adds by
  name, with passkey sign-in and a consent page.
- **[Rotating refresh tokens](../../docs/architecture/mcp-auth.md#tokens):** a replayed token ends
  its grant, and a revoke ends every token of a grant in one delete.
- **Bearer only:** the token route drops DPoP, and `verify` refuses a token bound to a key.
- **[Service clients](../../docs/architecture/mcp-auth.md#service-clients):** static tokens or
  `client_credentials`, with two digests at once for rotation, and a reload on `SIGHUP` through
  `auth.replaceServiceTokens(file)`.
- **A careful adapter:** the Elysia app refuses a wrong Host or Origin before it checks the token.
- **Test helpers:** `openTestAuth`, `authorizeTestClient`, and seeds for clients and passkeys, from
  `@zgeoff/mcp-auth/testing`.

For a command that only manages clients, grants and passkeys, call `openMCPAuthAdmin`.

## Documentation

[How mcp-auth works](../../docs/architecture/mcp-auth.md) covers grants, tokens, service clients and
sign-ins. Decision records 0001 to 0003 in [`docs/decisions/`](../../docs/decisions) give the
reasons.
