import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { createFakeClock } from '../../clock/create-fake-clock.ts';
import { buildAppJWT } from '../../test-utils/build-app-jwt.ts';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['a token it does not know', 'Bearer ghs_nobody'],
  ['a scheme it does not know', 'Basic abc'],
])('it answers 401 to %s', async (_title, authorization) => {
  setupTest();

  const response = await fetch('https://api.github.com/repos/acme/kiln', {
    headers: { authorization },
  });

  const body = await response.json();

  expect([response.status, body]).toStrictEqual([
    401,
    expect.objectContaining({ message: 'Bad credentials' }),
  ]);
});

test('it answers 401 to a token that expired on the clock', async () => {
  const clock = createFakeClock({ startMs: Date.parse('2026-05-01T00:00:00Z') });
  const github = createFakeGitHub({ clock });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln' });
  github.tokens.seed({ token: 'ghp_old', user: 'mira', expiresAt: '2026-05-01T00:00:00Z' });

  const response = await fetch('https://api.github.com/repos/acme/kiln', {
    headers: { authorization: 'token ghp_old' },
  });

  expect(response.status).toBe(401);
});

test.each([
  ['an issuer it does not know', { iss: 'Iv1.other', iat: 0, exp: 60 }],
  ['an iat ahead of the clock', { iss: 'Iv1.kiln', iat: 30, exp: 90 }],
  ['an exp in the past', { iss: 'Iv1.kiln', iat: -120, exp: -1 }],
  ['an exp over ten minutes ahead', { iss: 'Iv1.kiln', iat: 0, exp: 601 }],
])('it answers 401 to an app JWT with %s', async (_title, claims) => {
  const clock = createFakeClock({ startMs: 1_800_000_000_000 });
  const github = createFakeGitHub({ clock });

  network.use(...github.handlers);

  const app = github.apps.seed({ clientID: 'Iv1.kiln' });
  const now = 1_800_000_000;

  const jwt = buildAppJWT(app.privateKey, {
    iss: claims.iss,
    iat: now + claims.iat,
    exp: now + claims.exp,
  });

  const response = await fetch('https://api.github.com/app', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  expect(response.status).toBe(401);
});

test('it answers 401 to an app JWT that another key signed', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({});
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(app.privateKey, { iss: app.id, iat: now - 60, exp: now + 60 });
  const tampered = `${jwt.slice(0, -8)}AAAAAAAA`;

  const response = await fetch('https://api.github.com/app', {
    headers: { authorization: `Bearer ${tampered}` },
  });

  expect(response.status).toBe(401);
});

test('it takes a JWT signed with a PKCS#1 key, issued by the app ID', async () => {
  const ctx = setupTest();

  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });

  const app = ctx.github.apps.seed({ privateKey: keys.privateKey });
  const now = Math.floor(Date.now() / 1000);
  const jwt = buildAppJWT(keys.privateKey, { iss: app.id, iat: now - 60, exp: now + 60 });

  const response = await fetch('https://api.github.com/app', {
    headers: { authorization: `Bearer ${jwt}` },
  });

  expect(response.status).toBe(200);
});

test('it gives a seeded token no permission that its installation lacks', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({});

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: true, files: { 'a.txt': 'a' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'read' },
  });

  ctx.github.tokens.seed({
    token: 'ghs_wide',
    installationID: 7,
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  const read = await fetch('https://api.github.com/repos/acme/kiln/contents/a.txt', {
    headers: { authorization: 'Bearer ghs_wide' },
  });

  const write = await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_wide' },
    body: '{"content":"b"}',
  });

  const pulls = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    headers: { authorization: 'Bearer ghs_wide' },
  });

  expect([read.status, write.status, pulls.status]).toStrictEqual([200, 403, 403]);
});

test('it finds a repo whatever the case of its owner and name', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const response = await fetch('https://api.github.com/repos/ACME/Kiln');
  const body = await response.json();

  expect([response.status, body]).toMatchObject([200, { full_name: 'acme/kiln' }]);
});
