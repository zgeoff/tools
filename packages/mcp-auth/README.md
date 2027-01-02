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

In a test, read a sign-in page's HTML and sign its challenge with the stub authenticator that
enrolled the passkey:

```ts
import { buildStubAuthenticator, parsePasskeyPage, seedPasskey } from '@zgeoff/mcp-auth/testing';

const authenticator = buildStubAuthenticator();

await seedPasskey(auth, { authenticator });

const page = parsePasskeyPage(loginHTML); // { mode, options }

if (page.mode === 'get') {
  await authenticator.signAssertion(page.options, { origin: auth.issuer });
}
```

## Features

- **OAuth with PKCE:** for clients the owner adds by name, with passkey sign-in and a consent page.
- **Rotating refresh tokens:** programs that share a sign-in can refresh the same token within a
  minute and get the same answer. After that, a replaced token that hasn't expired works again until
  a later token of the grant is used. A program that refreshes the saved token and can't save the
  new one signs nobody out, but one that goes on to refresh the unsaved token can make the saved
  token stop working. Each successful refresh ends the grant's other unused refresh tokens, and
  records the reason `replaced_token` when it used a replaced one. A refused token leaves the grant
  alone. A revoke ends every token of a grant in one delete.
- **Bearer only:** the token route drops DPoP, and `verify` refuses a token bound to a key.
- **Service clients:** static tokens or `client_credentials`, with two digests at once for rotation.
  Open the server with `serviceTokens`. To reload from your app's `SIGHUP` handler, call
  `auth.replaceServiceTokens(file)` with the parsed file.
- **A careful adapter:** the Elysia app refuses a wrong Host or Origin before it checks the token.
- **Test helpers:** `openTestAuth`, `authorizeTestClient`, seeds for clients and passkeys, and
  `parsePasskeyPage` to read the WebAuthn options out of a sign-in or enrollment page, from
  `@zgeoff/mcp-auth/testing`.

For a command that only manages clients, grants and passkeys, call `openMCPAuthAdmin`.

## Documentation

Read decision records 0001 to 0003 and 0009 in [`docs/decisions/`](../../docs/decisions) for the
reasons.
