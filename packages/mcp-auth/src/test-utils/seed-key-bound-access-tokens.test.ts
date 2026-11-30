import { expect, onTestFinished, test } from 'bun:test';
import { z } from 'zod';
import { authorizeTestClient } from './authorize-test-client.ts';
import { openTestAuth } from './open-test-auth.ts';
import { seedKeyBoundAccessTokens } from './seed-key-bound-access-tokens.ts';

async function setupTest() {
  const server = await openTestAuth();

  onTestFinished(() => server.close());

  return server;
}

test('it binds each stored access token to a key', async () => {
  const ctx = await setupTest();

  await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  seedKeyBoundAccessTokens(ctx.database);

  const rows = z
    .array(z.object({ confirmation: z.string() }))
    .parse(ctx.database.query('select confirmation from oauthAccessToken').all());

  expect(rows).toStrictEqual([{ confirmation: '{"jkt":"thumbprint"}' }]);
});
