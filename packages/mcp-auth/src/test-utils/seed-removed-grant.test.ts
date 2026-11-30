import { expect, onTestFinished, test } from 'bun:test';
import { z } from 'zod';
import { authorizeTestClient } from './authorize-test-client.ts';
import { openTestAuth } from './open-test-auth.ts';
import { seedRemovedGrant } from './seed-removed-grant.ts';

async function setupTest() {
  const server = await openTestAuth();

  onTestFinished(() => server.close());

  return server;
}

test('it removes the row of the grant', async () => {
  const ctx = await setupTest();
  const tokens = await authorizeTestClient(ctx.auth, { scopes: ['read'] });

  seedRemovedGrant(ctx.database, tokens.grantID);

  const rows = z
    .array(z.object({ total: z.number() }))
    .parse(
      ctx.database.query('select count(*) as total from "user" where "id" = ?').all(tokens.grantID),
    );

  expect(rows).toStrictEqual([{ total: 0 }]);
});
