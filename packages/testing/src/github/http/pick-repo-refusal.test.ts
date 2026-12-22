import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { seedPrivateRepo } from '../../test-utils/seed-private-repo.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['no token', {}],
  ['a user who is no collaborator', { authorization: 'Bearer ghp_stranger' }],
])('it answers 404 on a private repo to %s', async (_title, headers) => {
  const ctx = setupTest();

  seedPrivateRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln', { headers });

  expect(response.status).toBe(404);
});

test('it answers 404 to an installation token for a repo outside the installation', async () => {
  const ctx = setupTest();

  seedPrivateRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/shed', {
    headers: { authorization: 'Bearer ghs_reader' },
  });

  expect(response.status).toBe(404);
});

test('it answers 403, naming the permission, to a token that lacks it', async () => {
  const ctx = setupTest();

  seedPrivateRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    headers: { authorization: 'Bearer ghs_reader' },
  });

  const body = await response.json();

  expect([
    response.status,
    response.headers.get('x-accepted-github-permissions'),
    body,
  ]).toStrictEqual([
    403,
    'pull_requests=read',
    expect.objectContaining({ message: 'Resource not accessible by integration' }),
  ]);
});

test('it answers 401 to a write with no token', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    body: '{"content":"b"}',
  });

  expect(response.status).toBe(401);
});

test.each([
  ['read', 403],
  ['write', 201],
] as const)('it gives a %s collaborator a write answer of %i', async (permission, status) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: '{"content":"b"}',
  });

  expect(response.status).toBe(status);
});
