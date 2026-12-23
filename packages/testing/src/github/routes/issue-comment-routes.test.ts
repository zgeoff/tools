import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lists the comments of an issue or a pull request, oldest first', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.issueComments.seed({ repo: 'acme/kiln', number: 1, body: 'one', author: 'mira' });
  ctx.github.issueComments.seed({ repo: 'acme/kiln', number: 1, body: 'two' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1/comments');
  const body = await response.json();

  expect(body).toMatchObject([
    {
      body: 'one',
      user: { login: 'mira' },
      html_url: 'https://github.com/acme/kiln/pull/1#issuecomment-1',
    },
    { body: 'two', user: { login: 'acme' } },
  ]);
});

test('it comments as the app with only the pull requests permission', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1/comments', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'glazed' }),
  });

  expect(response.status).toBe(201);

  expect(ctx.github.issueComments.list()).toMatchObject([
    { number: 1, body: 'glazed', author: 'potter[bot]' },
  ]);
});

test('it edits a comment', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { issues: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.issues.seed({ repo: 'acme/kiln' });
  ctx.github.issueComments.seed({ id: 5, repo: 'acme/kiln', number: 1, body: 'old' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/comments/5', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'new' }),
  });

  expect(response.status).toBe(200);
  expect(ctx.github.issueComments.read(5)?.body).toBe('new');
});

test.each([
  ['GET', '/issues/9/comments', undefined],
  ['POST', '/issues/9/comments', '{"body":"a"}'],
  ['PATCH', '/issues/comments/9', '{"body":"a"}'],
])('it answers 404 to %s %s', async (method, path, sent) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { issues: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const response = await fetch(`https://api.github.com/repos/acme/kiln${path}`, {
    method,
    headers: { authorization: 'Bearer ghs_potter' },
    ...(sent !== undefined && { body: sent }),
  });

  expect(response.status).toBe(404);
});

test('it answers 401 to a comment with no token', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.issues.seed({ repo: 'acme/kiln' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1/comments', {
    method: 'POST',
    body: '{"body":"a"}',
  });

  expect(response.status).toBe(401);
});

test('it answers 403, naming both permissions, to a token with neither', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.issues.seed({ repo: 'acme/kiln' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1/comments', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'a' }),
  });

  expect([response.status, response.headers.get('x-accepted-github-permissions')]).toStrictEqual([
    403,
    'issues=write; pull_requests=write',
  ]);
});

test('#seed refuses a comment on a number the repo does not have', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  expect(() => ctx.github.issueComments.seed({ repo: 'acme/kiln', number: 4 })).toThrow(
    'no issue or pull request 4',
  );
});
