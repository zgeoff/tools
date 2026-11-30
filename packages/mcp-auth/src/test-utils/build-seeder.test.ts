import { expect, onTestFinished, test } from 'bun:test';
import { z } from 'zod';
import { buildSeeder } from './build-seeder.ts';
import { openTestAuth } from './open-test-auth.ts';

async function setupTest() {
  const server = await openTestAuth();

  onTestFinished(() => server.close());

  return { ...server, seed: buildSeeder(server) };
}

test('#removedGrant removes the row of the grant', async () => {
  const ctx = await setupTest();
  const tokens = await ctx.seed.grant({ scopes: ['read'] });

  ctx.seed.removedGrant(tokens.grantID);

  const rows = z
    .array(z.object({ total: z.number() }))
    .parse(
      ctx.database.query('select count(*) as total from "user" where "id" = ?').all(tokens.grantID),
    );

  expect(rows).toStrictEqual([{ total: 0 }]);
});

test('#keyBoundAccessTokens binds each stored access token to a key', async () => {
  const ctx = await setupTest();

  await ctx.seed.grant({ scopes: ['read'] });

  ctx.seed.keyBoundAccessTokens();

  const rows = z
    .array(z.object({ confirmation: z.string() }))
    .parse(ctx.database.query('select confirmation from oauthAccessToken').all());

  expect(rows).toStrictEqual([{ confirmation: '{"jkt":"thumbprint"}' }]);
});

test('#removedGrant throws when the deps hold no database', async () => {
  const ctx = await setupTest();
  const tokens = await ctx.seed.grant({ scopes: ['read'] });

  const seed = buildSeeder({ auth: ctx.auth });

  expect(() => {
    seed.removedGrant(tokens.grantID);
  }).toThrow();
});
