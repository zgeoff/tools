import { expect, test } from 'bun:test';
import { z } from 'zod';
import { createFakeClock } from '../../clock/create-fake-clock.ts';
import { buildAppJWT } from '../../test-utils/build-app-jwt.ts';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads the app of the JWT', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

  const response = await fetch('https://api.github.com/app', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  const body = await response.json();

  expect(body).toMatchObject({ slug: 'potter', client_id: 'Iv1.kiln' });
});

test('it lists the installations of the app', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

  const response = await fetch('https://api.github.com/app/installations', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  const body = await response.json();

  expect(body).toMatchObject([{ id: 7, account: { login: 'acme' }, app_slug: 'potter' }]);
});

test.each([
  ['/repos/acme/kiln/installation', 200],
  ['/repos/acme/shed/installation', 404],
  ['/users/acme/installation', 200],
  ['/users/sol/installation', 404],
  ['/orgs/acme/installation', 404],
])('it answers the installation lookup %s with %i', async (path, status) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.repos.seed({ fullName: 'acme/shed' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

  const response = await fetch(`https://api.github.com${path}`, {
    headers: { authorization: `Bearer ${jwt}` },
  });

  expect(response.status).toBe(status);
});

test('it finds the installation of an organization', async () => {
  const ctx = setupTest();

  ctx.github.users.seed({ login: 'acme', type: 'Organization' });

  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

  const response = await fetch('https://api.github.com/orgs/acme/installation', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  const body = await response.json();

  expect(body).toMatchObject({ id: 7 });
});

test('it answers 401 to an installation token on an app route', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });
  ctx.github.tokens.seed({ token: 'ghs_x', installationID: 7 });

  const response = await fetch('https://api.github.com/app', {
    headers: { authorization: 'Bearer ghs_x' },
  });

  expect(response.status).toBe(401);
});

test('it mints a token that lasts an hour and reaches only what the request names', async () => {
  const clock = createFakeClock({ startMs: Date.parse('2026-05-01T12:00:00Z') });
  const github = createFakeGitHub({ clock });

  network.use(...github.handlers);

  const app = github.apps.seed({});
  const now = Date.parse('2026-05-01T12:00:00Z') / 1000;
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now, exp: now + 600 });

  github.repos.seed({ fullName: 'acme/kiln', private: true });
  github.repos.seed({ fullName: 'acme/shed', private: true });

  github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln', 'acme/shed'],
    permissions: { contents: 'write', checks: 'write' },
    tokens: ['ghs_first'],
  });

  const response = await fetch('https://api.github.com/app/installations/7/access_tokens', {
    method: 'POST',
    headers: { authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ repositories: ['kiln'], permissions: { contents: 'read' } }),
  });

  const body = await response.json();

  const named = await fetch('https://api.github.com/repos/acme/kiln', {
    headers: { authorization: 'Bearer ghs_first' },
  });

  const unnamed = await fetch('https://api.github.com/repos/acme/shed', {
    headers: { authorization: 'Bearer ghs_first' },
  });

  expect([response.status, body]).toStrictEqual([
    201,
    expect.objectContaining({
      token: 'ghs_first',
      expires_at: '2026-05-01T13:00:00Z',
      permissions: { contents: 'read' },
      repository_selection: 'selected',
    }),
  ]);

  expect([named.status, unnamed.status]).toStrictEqual([200, 404]);
});

test.each([
  ['an installation it does not have', '9', {}, 404],
  ['a repo outside the installation', '7', { repositories: ['shed'] }, 422],
  ['a repository ID outside the installation', '7', { repository_ids: [99] }, 422],
  ['a permission the installation lacks', '7', { permissions: { contents: 'write' } }, 422],
])('it refuses to mint for %s', async (_title, id, request, status) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.repos.seed({ fullName: 'acme/shed' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

  const response = await fetch(`https://api.github.com/app/installations/${id}/access_tokens`, {
    method: 'POST',
    headers: { authorization: `Bearer ${jwt}` },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(status);
});

test('it lists the repositories of an installation token', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln', slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });
  ctx.github.tokens.seed({ token: 'ghs_x', installationID: 7 });

  const response = await fetch('https://api.github.com/installation/repositories', {
    headers: { authorization: 'Bearer ghs_x' },
  });

  const body = await response.json();

  expect(body).toMatchObject({ total_count: 1, repositories: [{ full_name: 'acme/kiln' }] });
});

test.each([
  ['no token', {}, 401],
  ['a user token', { authorization: 'Bearer ghp_x' }, 403],
])('it refuses to list installation repositories to %s', async (_title, headers, status) => {
  const ctx = setupTest();

  ctx.github.tokens.seed({ token: 'ghp_x', user: 'mira' });

  const response = await fetch('https://api.github.com/installation/repositories', { headers });

  expect(response.status).toBe(status);
});

test.each(['/repos/ACME/Kiln/installation', '/users/ACME/installation'])(
  'it answers the installation lookup %s whatever its case',
  async (path) => {
    const ctx = setupTest();
    const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln' });
    const now = Math.floor(Date.now() / 1000);
    const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

    ctx.github.repos.seed({ fullName: 'acme/kiln' });
    ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'] });

    const response = await fetch(`https://api.github.com${path}`, {
      headers: { authorization: `Bearer ${jwt}` },
    });

    expect(response.status).toBe(200);
  },
);

test.each([
  ['a seeded string that a counted one repeats', ['ghs_1']],
  ['a counted string that a seeded one repeats', []],
])('it mints two different tokens with %s', async (_title, seeded) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ clientID: 'Iv1.kiln' });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: 'Iv1.kiln', iat: now - 30, exp: now + 300 });

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.installations.seed({ id: 7, appID: app.id, repos: ['acme/kiln'], tokens: seeded });
  ctx.github.installations.seed({ id: 8, appID: app.id, repos: ['acme/kiln'], tokens: ['ghs_1'] });

  const first = await fetch('https://api.github.com/app/installations/7/access_tokens', {
    method: 'POST',
    headers: { authorization: `Bearer ${jwt}` },
  });

  const second = await fetch(
    `https://api.github.com/app/installations/${seeded.length === 0 ? 8 : 7}/access_tokens`,
    { method: 'POST', headers: { authorization: `Bearer ${jwt}` } },
  );

  const firstJSON = await first.json();
  const secondJSON = await second.json();

  const minted = z.object({ token: z.string() });

  expect(minted.parse(secondJSON).token).not.toBe(minted.parse(firstJSON).token);
});
