<div align="center">
  <h1>@zgeoff/mcp-auth</h1>

  <p>
    <a href="https://www.npmjs.com/package/@zgeoff/mcp-auth"><img src="https://img.shields.io/npm/v/@zgeoff/mcp-auth" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a> 
  </p>
</div>

**mcp-auth** is an OAuth server for hosted MCP clients, such as Claude.ai connectors, that need
access to your app's `/mcp` route. The owner signs in with a passkey.

atc, boxxy, pepys and impz use mcp-auth. Each app configures its own scopes, paths, tables and grant
limits.

## Install

```sh
bun add @zgeoff/mcp-auth kysely
```

Run mcp-auth on Bun. The adapter uses Elysia 2, an optional peer dependency.

## Usage

Open the server once at startup with a `bun:sqlite` connection you own. If you use Kysely on that
connection, pass your Kysely instance as `database` so Kysely and the server share one driver lock.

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

Serve the OAuth server from Elysia.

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

Give your CI job a service client. Show the secret once and store only the digest in the
service-token file.

```ts
import { mintServiceSecret } from '@zgeoff/mcp-auth';

const minted = mintServiceSecret(); // { secret, digest }
```

## Features

- **OAuth with PKCE:** for clients the owner adds by name, with passkey sign-in and a consent page.
- **Rotating refresh tokens:** replaying a refresh token ends its grant. Revoking a grant deletes
  all its tokens in a single delete.
- **Bearer only:** the token route drops DPoP, and `verify` refuses a token bound to a key.
- **Service clients:** static tokens or `client_credentials`, with two digests at once for rotation.
  Open the server with `serviceTokens`. To reload from your app's `SIGHUP` handler, call
  `auth.replaceServiceTokens(file)` with the parsed file.
- **Host and Origin checks:** the Elysia adapter rejects requests with an invalid Host or Origin
  before checking the token.
- **Test helpers:** `openTestAuth`, `authorizeTestClient`, and seeds for clients and passkeys, from
  `@zgeoff/mcp-auth/testing`.

For a command that only manages clients, grants and passkeys, call `openMCPAuthAdmin`.

## Documentation

Read decision records 0001 to 0003 in [`docs/decisions/`](../../docs/decisions) for the reasons
behind the design.
