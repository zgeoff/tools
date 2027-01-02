import { expect, onTestFinished, setSystemTime, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { openMCPAuthAdmin } from '../open-mcp-auth-admin.ts';
import { authorizeTestClient } from '../test-utils/authorize-test-client.ts';
import { buildFormRequest } from '../test-utils/build-form-request.ts';
import { buildSeeder } from '../test-utils/build-seeder.ts';
import { buildStubClock } from '../test-utils/build-stub-clock.ts';
import { buildTestRequester } from '../test-utils/build-test-requester.ts';
import { createTestDatabase } from '../test-utils/create-test-database.ts';
import { hookSQLiteStatements } from '../test-utils/hook-sqlite-statements.ts';
import { openTestAuth } from '../test-utils/open-test-auth.ts';
import { seedInterruptedRefresh } from '../test-utils/seed-interrupted-refresh.ts';
import type { GrantID } from '../types.ts';

async function setupTest() {
  const directory = mkdtempSync(join(tmpdir(), 'mcp-auth-token-'));

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  const serverDatabase = createTestDatabase(join(directory, 'auth.sqlite'));

  serverDatabase.run('PRAGMA journal_mode = WAL');
  serverDatabase.run('PRAGMA busy_timeout = 2000');

  const server = await openTestAuth({ database: serverDatabase });

  onTestFinished(() => server.close());

  // The other process: its own connection on the same file, and its own handle.
  const otherDatabase = createTestDatabase(join(directory, 'auth.sqlite'));

  otherDatabase.run('PRAGMA busy_timeout = 2000');

  const other = await openMCPAuthAdmin({
    database: otherDatabase,
    scopes: ['read', 'write'],
    tables: { passkey: 'app_passkey', enrollmentToken: 'app_enrollment_token' },
    clock: buildStubClock(),
    onGrantRevoked: () => {},
  });

  onTestFinished(async () => {
    await other.close();

    otherDatabase.close();
  });

  const seed = buildSeeder({ auth: server.auth, database: serverDatabase, otherDatabase });
  const CountSchema = z.object({ total: z.number() });
  const TokensSchema = z.object({ access_token: z.string(), refresh_token: z.string() });

  const makeSendToken =
    (auth: typeof server.auth) =>
    (fields: Record<string, string>, headers: Record<string, string> = {}) =>
      auth.routes.token(
        buildFormRequest('https://app.example/oauth2/token', new URLSearchParams(fields), headers),
        buildTestRequester(),
      );

  const makeRefresh = (auth: typeof server.auth) => {
    const sendToken = makeSendToken(auth);

    return (clientID: string, refreshToken: string, fields: Record<string, string> = {}) =>
      sendToken({
        grant_type: 'refresh_token',
        client_id: clientID,
        refresh_token: refreshToken,
        ...fields,
      });
  };

  onTestFinished(() => {
    setSystemTime();
  });

  return {
    ...server,
    other,
    seed,
    sendToken: makeSendToken(server.auth),
    refresh: makeRefresh(server.auth),

    // better-auth reads the system time, and the core reads its clock.
    passTime: (durationMs: number) => {
      server.clock.advance(durationMs);

      setSystemTime(new Date(Date.now() + durationMs));
    },

    // A restart: the same database, and none of the server's memory.
    reopen: async () => {
      await server.auth.close();

      const reopened = await openTestAuth({ database: serverDatabase });

      onTestFinished(() => reopened.auth.close());

      return { ...reopened, refresh: makeRefresh(reopened.auth) };
    },

    // Another connection's work runs at that exact point only when it is
    // synchronous, so this deletes the grant row with the core's own statement
    // and skips the admin handle's async layers.
    revokeBefore: (pattern: RegExp, grantID: GrantID) => {
      let hasRun = false;

      hookSQLiteStatements(serverDatabase, (statement) => {
        if (!hasRun && pattern.test(statement)) {
          hasRun = true;

          seed.removedGrant(grantID);
        }
      });

      return { hasRun: () => hasRun };
    },
    runBefore: (pattern: RegExp, act: () => void) => {
      let hasRun = false;

      hookSQLiteStatements(serverDatabase, (statement) => {
        if (!hasRun && pattern.test(statement)) {
          hasRun = true;

          act();
        }
      });
    },
    readTokens: async (answer: Response) => {
      const body: unknown = await answer.json();

      return TokensSchema.parse(body);
    },
    readRefreshTokenRows: () =>
      otherDatabase
        .query('select token, revoked, rotatedAt from "oauthRefreshToken" order by rowid')
        .all(),
    countRows: (grantID: GrantID) => {
      const count = (table: string, column: string) =>
        CountSchema.parse(
          otherDatabase
            .query(`select count(*) as total from "${table}" where "${column}" = ?`)
            .get(grantID),
        ).total;

      return {
        grants: count('user', 'id'),
        accessTokens: count('oauthAccessToken', 'userId'),
        refreshTokens: count('oauthRefreshToken', 'userId'),
        sessions: count('session', 'userId'),
      };
    },
  };
}

// The statements of one refresh, in the order better-auth runs them.
test.each([
  ['after the read, before the old token is spent', /^update "oauthRefreshToken" set/u],
  ['before the new refresh token is written', /^insert into "oauthRefreshToken"/u],
  ['between the new refresh token and the new access token', /^insert into "oauthAccessToken"/u],
])(
  '#answerTokenRequest leaves no live token and answers invalid_grant to a refresh that a revoke on another connection interrupts %s',
  async (_point, pattern) => {
    const ctx = await setupTest();
    const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

    const revoke = ctx.revokeBefore(pattern, tokens.grantID);

    const answer = await ctx.refresh(tokens.clientID, tokens.refreshToken);
    const body: unknown = await answer.json();

    expect(revoke.hasRun()).toBeTrue();

    expect(ctx.countRows(tokens.grantID)).toStrictEqual({
      grants: 0,
      accessTokens: 0,
      refreshTokens: 0,
      sessions: 0,
    });

    expect(answer.status).toBe(400);
    expect(body).toMatchObject({ error: 'invalid_grant' });
  },
);

test.each([
  ['after the read, before the old token is spent', /^update "oauthRefreshToken" set/u],
  ['before the new refresh token is written', /^insert into "oauthRefreshToken"/u],
  ['between the new refresh token and the new access token', /^insert into "oauthAccessToken"/u],
])(
  '#answerTokenRequest lets no access token verify after a revoke on another connection %s',
  async (_point, pattern) => {
    const ctx = await setupTest();
    const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

    ctx.revokeBefore(pattern, tokens.grantID);

    const answer = await ctx.refresh(tokens.clientID, tokens.refreshToken);
    const body: unknown = await answer.json();

    const issued = z.object({ access_token: z.string() }).safeParse(body);

    const access = await ctx.auth.verify(tokens.accessToken);

    expect(access).toBeNull();
    expect(issued.success).toBeFalse();
  },
);

test('#answerTokenRequest answers invalid_grant to a refresh after a revoke', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.other.grants.revoke(tokens.grantID);

  const answer = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const body: unknown = await answer.json();

  expect(answer.status).toBe(400);
  expect(body).toMatchObject({ error: 'invalid_grant' });
});

test('#answerTokenRequest leaves no token after a revoke that follows a refresh', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const answer = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const answered: unknown = await answer.json();

  const body = z.object({ access_token: z.string() }).parse(answered);

  await ctx.other.grants.revoke(tokens.grantID);

  const access = await ctx.auth.verify(body.access_token);

  expect(access).toBeNull();
  expect(ctx.countRows(tokens.grantID).refreshTokens).toBe(0);
});

test('#answerTokenRequest refreshes again with a token replaced hours ago, and ends its unused replacement', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const unused = await ctx.readTokens(first);

  ctx.passTime(5 * 60 * 60_000);

  const again = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const renewed = await ctx.readTokens(again);
  const late = await ctx.refresh(tokens.clientID, unused.refresh_token);
  const next = await ctx.refresh(tokens.clientID, renewed.refresh_token);
  const access = await ctx.auth.verify(renewed.access_token);
  const lateBody: unknown = await late.json();

  expect(late.status).toBe(400);
  expect(lateBody).toMatchObject({ error: 'invalid_grant' });
  expect(next.status).toBe(200);
  expect(access).toMatchObject({ kind: 'oauth', grantID: tokens.grantID });
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest records the reason replaced_token for a refresh with a token replaced hours ago', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  ctx.passTime(5 * 60 * 60_000);

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  expect(ctx.events.at(-1)).toStrictEqual({
    kind: 'token_exchange',
    outcome: 'succeeded',
    reason: 'replaced_token',
    path: '/oauth2/token',
    requester: buildTestRequester(),
    client: { id: tokens.clientID, name: expect.any(String) },
  });
});

test('#answerTokenRequest refuses a stale refresh token, records it and leaves the grant', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const middle = await ctx.readTokens(first);
  const second = await ctx.refresh(tokens.clientID, middle.refresh_token);
  const newest = await ctx.readTokens(second);

  ctx.passTime(62_000);

  const stale = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const body: unknown = await stale.json();

  const event = ctx.events.at(-1);

  const next = await ctx.refresh(tokens.clientID, newest.refresh_token);

  expect(stale.status).toBe(400);
  expect(body).toMatchObject({ error: 'invalid_grant' });

  expect(event).toMatchObject({
    kind: 'token_exchange',
    outcome: 'rejected',
    reason: 'invalid_grant',
  });

  expect(next.status).toBe(200);
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest refuses an unapproved scope for a replaced token, and its replacement still works', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const saved = await ctx.readTokens(first);

  ctx.passTime(62_000);

  const refused = await ctx.refresh(tokens.clientID, tokens.refreshToken, { scope: 'write' });
  const body: unknown = await refused.json();
  const next = await ctx.refresh(tokens.clientID, saved.refresh_token);

  expect(refused.status).toBe(400);
  expect(body).toMatchObject({ error: 'invalid_scope' });
  expect(next.status).toBe(200);
});

test('#answerTokenRequest leaves one live token when a replaced token is refused a scope and then refreshes', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const old = await ctx.readTokens(first);

  ctx.passTime(62_000);

  await ctx.refresh(tokens.clientID, tokens.refreshToken, { scope: 'write' });

  const again = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const renewed = await ctx.readTokens(again);
  const late = await ctx.refresh(tokens.clientID, old.refresh_token);
  const next = await ctx.refresh(tokens.clientID, renewed.refresh_token);

  expect(late.status).toBe(400);
  expect(next.status).toBe(200);
});

test('#answerTokenRequest keeps a stale token refused after its replacement is refused a scope', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const middle = await ctx.readTokens(first);
  const second = await ctx.refresh(tokens.clientID, middle.refresh_token);
  const newest = await ctx.readTokens(second);

  ctx.passTime(62_000);

  await ctx.refresh(tokens.clientID, middle.refresh_token, { scope: 'write' });

  const stale = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const next = await ctx.refresh(tokens.clientID, newest.refresh_token);

  expect(stale.status).toBe(400);
  expect(next.status).toBe(200);
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest refuses an expired replaced token, and its replacement still works', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  ctx.passTime(20 * 24 * 60 * 60_000);

  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const saved = await ctx.readTokens(first);

  ctx.passTime(11 * 24 * 60 * 60_000);

  const before = ctx.readRefreshTokenRows();

  const expired = await ctx.refresh(tokens.clientID, tokens.refreshToken);

  const after = ctx.readRefreshTokenRows();

  const next = await ctx.refresh(tokens.clientID, saved.refresh_token);

  expect(expired.status).toBe(400);
  expect(after).toStrictEqual(before);
  expect(next.status).toBe(200);
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest refreshes with a token replaced just before the server restarted', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const lost = await ctx.readTokens(first);
  const restarted = await ctx.reopen();
  const again = await restarted.refresh(tokens.clientID, tokens.refreshToken);
  const renewed = await ctx.readTokens(again);
  const access = await restarted.auth.verify(renewed.access_token);

  expect(renewed.refresh_token).not.toBe(lost.refresh_token);
  expect(access).toMatchObject({ kind: 'oauth', grantID: tokens.grantID });
});

test('#answerTokenRequest gives two refreshes with a replaced token that run together the same tokens', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  ctx.passTime(62_000);

  const [one, two] = await Promise.all([
    ctx.refresh(tokens.clientID, tokens.refreshToken),
    ctx.refresh(tokens.clientID, tokens.refreshToken),
  ]);

  const oneTokens = await ctx.readTokens(one);
  const twoTokens = await ctx.readTokens(two);
  const access = await ctx.auth.verify(twoTokens.access_token);
  const next = await ctx.refresh(tokens.clientID, twoTokens.refresh_token);

  expect(twoTokens).toStrictEqual(oneTokens);
  expect(access).toMatchObject({ kind: 'oauth', grantID: tokens.grantID });
  expect(next.status).toBe(200);
});

test('#answerTokenRequest leaves one live token when a replaced token and its replacement refresh together', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const saved = await ctx.readTokens(first);

  ctx.passTime(62_000);

  const [fromReplaced, fromSaved] = await Promise.all([
    ctx.refresh(tokens.clientID, tokens.refreshToken),
    ctx.refresh(tokens.clientID, saved.refresh_token),
  ]);

  expect([fromReplaced.status, fromSaved.status]).toIncludeSameMembers([200, 400]);
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest refreshes again with a token whose replacement was never stored', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await seedInterruptedRefresh(ctx, tokens);

  const again = await ctx.refresh(tokens.clientID, tokens.refreshToken);

  expect(again.status).toBe(200);
});

test('#answerTokenRequest finds every token dead after an owner revokes a grant whose replaced token refreshed again', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const unused = await ctx.readTokens(first);

  ctx.passTime(62_000);

  const again = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const renewed = await ctx.readTokens(again);

  await ctx.auth.grants.revoke(tokens.grantID);

  const replays = await Promise.all([
    ctx.refresh(tokens.clientID, tokens.refreshToken),
    ctx.refresh(tokens.clientID, unused.refresh_token),
    ctx.refresh(tokens.clientID, renewed.refresh_token),
  ]);

  const access = await ctx.auth.verify(renewed.access_token);

  expect(replays.map((replay) => replay.status)).toStrictEqual([400, 400, 400]);
  expect(access).toBeNull();
});

test('#answerTokenRequest repeats its answer to a refresh token replaced less than a minute ago', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);

  ctx.passTime(50_000);

  const second = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const firstTokens = await ctx.readTokens(first);
  const secondTokens = await ctx.readTokens(second);

  expect(secondTokens).toStrictEqual(firstTokens);
  expect(ctx.revoked).toStrictEqual([]);
});

test.each([
  ['names the resource', { resource: 'https://app.example/mcp' }],
  ['names every scope, in another order', { scope: 'offline_access write read' }],
])('#answerTokenRequest repeats its answer to a second refresh that %s', async (_name, fields) => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read', 'write'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const second = await ctx.refresh(tokens.clientID, tokens.refreshToken, fields);
  const firstTokens = await ctx.readTokens(first);
  const secondTokens = await ctx.readTokens(second);
  const next = await ctx.refresh(tokens.clientID, firstTokens.refresh_token);

  expect(secondTokens).toStrictEqual(firstTokens);
  expect(next.status).toBe(200);
});

test('#answerTokenRequest repeats no answer to a request that asks for fewer scopes', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read', 'write'] });
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);

  const second = await ctx.refresh(tokens.clientID, tokens.refreshToken, {
    scope: 'read offline_access',
  });

  const firstTokens = await ctx.readTokens(first);
  const secondTokens = await ctx.readTokens(second);
  const access = await ctx.auth.verify(secondTokens.access_token);

  expect(secondTokens.refresh_token).not.toBe(firstTokens.refresh_token);
  expect(access).toMatchObject({ scopes: ['read'] });
});

test('#answerTokenRequest repeats no full answer when the last of two scopes is narrower', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read', 'write'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  const form = new URLSearchParams([
    ['grant_type', 'refresh_token'],
    ['client_id', tokens.clientID],
    ['refresh_token', tokens.refreshToken],
    ['scope', 'read write offline_access'],
    ['scope', 'read offline_access'],
  ]);

  const narrowed = await ctx.auth.routes.token(
    buildFormRequest('https://app.example/oauth2/token', form),
    buildTestRequester(),
  );

  const narrowedTokens = await ctx.readTokens(narrowed);
  const access = await ctx.auth.verify(narrowedTokens.access_token);

  expect(access).toMatchObject({ scopes: ['read'] });
});

test('#answerTokenRequest repeats no answer to a request for another resource', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  const answer = await ctx.refresh(tokens.clientID, tokens.refreshToken, {
    resource: 'https://other.example/mcp',
  });

  const body: unknown = await answer.json();

  expect(answer.status).toBe(400);
  expect(body).toMatchObject({ error: 'invalid_target' });
});

test('#answerTokenRequest refreshes with the token it repeated', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  const repeated = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const body: unknown = await repeated.json();

  const next = await ctx.refresh(
    tokens.clientID,
    z.object({ refresh_token: z.string() }).parse(body).refresh_token,
  );

  expect(next.status).toBe(200);
});

test('#answerTokenRequest gives refreshes of one token that run together the same tokens', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  const answers = await Promise.all([
    ctx.refresh(tokens.clientID, tokens.refreshToken),
    ctx.refresh(tokens.clientID, tokens.refreshToken),
    ctx.refresh(tokens.clientID, tokens.refreshToken),
  ]);

  const bodies: unknown[] = await Promise.all(answers.map((answer) => answer.json()));

  const issued = bodies.map((body) =>
    z.object({ access_token: z.string(), refresh_token: z.string() }).parse(body),
  );

  const access = await ctx.auth.verify(issued[0]?.access_token ?? '');

  expect(new Set(issued.map((body) => body.access_token)).size).toBe(1);
  expect(new Set(issued.map((body) => body.refresh_token)).size).toBe(1);
  expect(access).toMatchObject({ kind: 'oauth', grantID: tokens.grantID });
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest repeats no answer once the grant is revoked', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);
  await ctx.other.grants.revoke(tokens.grantID);

  const replay = await ctx.refresh(tokens.clientID, tokens.refreshToken);

  expect(replay.status).toBe(400);
});

test('#answerTokenRequest changes nothing when another client presents a replaced refresh token', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });
  const stranger = await ctx.auth.clients.add('stranger', ['https://stranger.example/callback']);
  const first = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const saved = await ctx.readTokens(first);

  ctx.passTime(62_000);

  const before = ctx.readRefreshTokenRows();

  const refused = await ctx.refresh(stranger.clientID, tokens.refreshToken);

  const after = ctx.readRefreshTokenRows();

  const grants = await ctx.auth.grants.list();
  const next = await ctx.refresh(tokens.clientID, saved.refresh_token);

  expect(refused.status).toBe(400);
  expect(after).toStrictEqual(before);
  expect(grants.map((grant) => grant.grantID)).toStrictEqual([tokens.grantID]);
  expect(next.status).toBe(200);
  expect(ctx.revoked).toStrictEqual([]);
});

test('#answerTokenRequest issues a bearer token to a client that sends a DPoP header', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  const answer = await ctx.sendToken(
    {
      grant_type: 'refresh_token',
      client_id: tokens.clientID,
      refresh_token: tokens.refreshToken,
    },
    { dpop: 'not-a-proof' },
  );

  const answered: unknown = await answer.json();

  const body = z.object({ access_token: z.string(), token_type: z.string() }).parse(answered);

  const access = await ctx.auth.verify(body.access_token);

  expect(body.token_type).toBe('Bearer');
  expect(access).toMatchObject({ kind: 'oauth', grantID: tokens.grantID });
});

test('#answerTokenRequest records a refused exchange with its error code and client but no token', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, 'not-a-refresh-token');

  const event = ctx.events.at(-1);

  expect(event).toStrictEqual({
    kind: 'token_exchange',
    outcome: 'rejected',
    reason: 'invalid_grant',
    path: '/oauth2/token',
    requester: buildTestRequester(),
    client: { id: tokens.clientID, name: expect.any(String) },
  });
});

test('#answerTokenRequest records a succeeded exchange', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  expect(ctx.events.at(-1)).toMatchObject({
    kind: 'token_exchange',
    outcome: 'succeeded',
    client: { id: tokens.clientID },
  });
});

test('#answerTokenRequest refuses a request with no body', async () => {
  const ctx = await setupTest();

  const answer = await ctx.auth.routes.token(
    new Request('https://app.example/oauth2/token', { method: 'POST' }),
    buildTestRequester(),
  );

  const body: unknown = await answer.json();

  expect(answer.status).toBe(400);
  expect(body).toMatchObject({ error: 'invalid_request' });
});

test('#answerTokenRequest records a refused exchange for a body over the size limit', async () => {
  const ctx = await setupTest();

  const secret = `svcs_${'q'.repeat(43)}`;

  await ctx.sendToken({
    grant_type: 'client_credentials',
    client_secret: secret,
    padding: 'p'.repeat(100_000),
  });

  expect(ctx.events.at(-1)).toStrictEqual({
    kind: 'token_exchange',
    outcome: 'rejected',
    reason: 'invalid_request',
    path: '/oauth2/token',
    requester: buildTestRequester(),
  });

  expect(JSON.stringify(ctx.events)).not.toInclude(secret);
});

test('#answerTokenRequest ends the sessions of a grant once its tokens exist', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  expect(ctx.countRows(tokens.grantID).sessions).toBe(0);
});

test.each([
  ['a repeated refresh token', 'grant_type=refresh_token&refresh_token=one&refresh_token=two'],
  ['a repeated client', 'grant_type=refresh_token&refresh_token=one&client_id=a&client_id=b'],
  ['a grant type with a space', 'grant_type=refresh_token%20&refresh_token=one'],
])('#answerTokenRequest refuses %s', async (_name, form) => {
  const ctx = await setupTest();

  const answer = await ctx.auth.routes.token(
    buildFormRequest('https://app.example/oauth2/token', new URLSearchParams(form)),
    buildTestRequester(),
  );

  const body: unknown = await answer.json();

  expect(answer.status).toBe(400);
  expect(body).toMatchObject({ error: 'invalid_request' });
});

test('#answerTokenRequest gives working tokens when the minute runs out during a repeated refresh', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  await ctx.refresh(tokens.clientID, tokens.refreshToken);

  ctx.runBefore(/from "oauthRefreshToken"/u, () => {
    ctx.passTime(62_000);
  });

  const replay = await ctx.refresh(tokens.clientID, tokens.refreshToken);
  const renewed = await ctx.readTokens(replay);
  const access = await ctx.auth.verify(renewed.access_token);

  expect(access).toMatchObject({ kind: 'oauth', grantID: tokens.grantID });
  expect(ctx.revoked).toStrictEqual([]);
});
