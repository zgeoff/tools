import { expect, onTestFinished, test } from 'bun:test';
import { authorizeTestClient } from './authorize-test-client.ts';
import { openTestAuth } from './open-test-auth.ts';
import { seedInterruptedRefresh } from './seed-interrupted-refresh.ts';

test('#seedInterruptedRefresh leaves the spent refresh token as the only one of the grant', async () => {
  const server = await openTestAuth();

  onTestFinished(() => server.close());

  const tokens = await authorizeTestClient(server.auth, { scopes: ['read'] });

  await seedInterruptedRefresh(server, tokens);

  const rows = server.database.query('select revoked, rotatedAt from "oauthRefreshToken"').all();

  expect(rows).toStrictEqual([{ revoked: expect.any(String), rotatedAt: expect.any(String) }]);
});
