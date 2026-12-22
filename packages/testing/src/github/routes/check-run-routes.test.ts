import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { seedInstalledRepo } from '../../test-utils/seed-installed-repo.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it creates a check run of the app', async () => {
  const ctx = setupTest();
  const seeded = seedInstalledRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      name: 'review',
      head_sha: seeded.head,
      conclusion: 'neutral',
      output: { title: 'One note', summary: 'see it' },
    }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([
    201,
    { name: 'review', status: 'completed', app: { slug: 'potter' } },
  ]);

  expect(ctx.github.checkRuns.list({ repo: 'acme/kiln' })).toMatchObject([
    { appID: seeded.app.id, conclusion: 'neutral', title: 'One note' },
  ]);
});

test.each([
  ['an unknown commit', { name: 'review', head_sha: 'f'.repeat(40) }],
  ['no name', { head_sha: 'f'.repeat(40) }],
])('it answers 422 for a check run with %s', async (_title, request) => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(422);
});

test('it lets no user create a check run', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'admin' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: '{}',
  });

  expect(response.status).toBe(403);
});
