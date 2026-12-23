import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it creates a check run of the app', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { checks: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      name: 'review',
      head_sha: head,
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
    { appID: app.id, conclusion: 'neutral', title: 'One note' },
  ]);
});

test.each([
  ['an unknown commit', { name: 'review', head_sha: 'f'.repeat(40) }],
  ['no name', { head_sha: 'f'.repeat(40) }],
])('it answers 422 for a check run with %s', async (_title, request) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { checks: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(422);
});

test('it lets no user create a check run', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'admin' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: '{}',
  });

  expect(response.status).toBe(403);
});

test('it names the app of a run whose app no seed made', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  ctx.github.checkRuns.seed({ repo: 'acme/kiln', sha, name: 'build', appID: 15_368 });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/commits/${sha}/check-runs`);
  const body = await response.json();

  expect(body).toMatchObject({ check_runs: [{ app: { id: 15_368, slug: 'app-15368' } }] });
});

test.each([
  ['completed_at and no conclusion', { completed_at: '2026-05-01T00:00:00Z' }],
  ['a started_at that is no time', { started_at: 'invalid' }],
  ['a completed_at that is no time', { completed_at: 'invalid', conclusion: 'success' }],
])('it answers 422 to %s, and creates no run', async (_title, fields) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { checks: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const response = await fetch('https://api.github.com/repos/acme/kiln/check-runs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ name: 'review', head_sha: head, ...fields }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.checkRuns.list()).toStrictEqual([]);
});
