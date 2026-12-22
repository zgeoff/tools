import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lists the open issues and pull requests of a repo, the newest first', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.issues.seed({ repo: 'acme/kiln', title: 'Crack', labels: ['bug'] });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.issues.seed({ repo: 'acme/kiln', title: 'Old', state: 'closed' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues');
  const body = await response.json();

  expect(body).toMatchObject([
    { number: 2, pull_request: { url: 'https://api.github.com/repos/acme/kiln/pulls/2' } },
    { number: 1, title: 'Crack', labels: [{ name: 'bug' }] },
  ]);
});

test.each([
  ['labels=bug', [1]],
  ['state=all&direction=asc', [1, 2]],
  ['state=closed&sort=updated', [2]],
  ['since=2999-01-01T00:00:00Z', []],
])('it filters and orders issues by "%s"', async (query, numbers) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.issues.seed({ repo: 'acme/kiln', labels: ['bug'] });
  ctx.github.issues.seed({ repo: 'acme/kiln', state: 'closed' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/issues?${query}`);
  const bodyJSON = await response.json();

  const body = z.array(z.object({ number: z.number() })).parse(bodyJSON);

  expect(body.map((issue) => issue.number)).toStrictEqual(numbers);
});

test('it reads one issue with the count of its comments', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.issues.seed({ repo: 'acme/kiln', title: 'Crack', body: 'in the lid' });
  ctx.github.issueComments.seed({ repo: 'acme/kiln', number: 1, body: 'seen' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1');
  const body = await response.json();

  expect(body).toMatchObject({ title: 'Crack', body: 'in the lid', comments: 1 });
  expect(body).not.toHaveProperty('pull_request');
});

test('it reads a pull request as an issue', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1');
  const body = await response.json();

  expect(body).toMatchObject({ number: 1, pull_request: { merged_at: null } });
});

test('it refuses an issue to a token that has only pull requests', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'read' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.repos.update('acme/kiln', { private: true });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/1', {
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect([response.status, response.headers.get('x-accepted-github-permissions')]).toStrictEqual([
    403,
    'issues=read',
  ]);
});

test('it answers 404 for an issue the repo does not have', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues/9');

  expect(response.status).toBe(404);
});

test('it opens an issue as the app, numbered after the pull requests', async () => {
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
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Crack', body: 'lid', labels: ['bug'] }),
  });

  expect(response.status).toBe(201);

  expect(ctx.github.issues.list({ repo: 'acme/kiln' })).toMatchObject([
    { number: 2, title: 'Crack', body: 'lid', user: 'potter[bot]', labels: ['bug'] },
  ]);
});

test('it answers 403, naming the permission, to a token that may not open issues', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Crack' }),
  });

  expect([response.status, response.headers.get('x-accepted-github-permissions')]).toStrictEqual([
    403,
    'issues=write',
  ]);
});

test('it answers 422 to an issue with no title', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'lid' }),
  });

  expect(response.status).toBe(422);
});

test('#seed keeps one number sequence for issues and pull requests', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  expect(() => ctx.github.issues.seed({ repo: 'acme/kiln', number: 1 })).toThrow(
    'has a pull request 1',
  );

  expect(ctx.github.issues.seed({ repo: 'acme/kiln' }).number).toBe(2);
});

test('#seed refuses a pull request with the number of an issue', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.issues.seed({ repo: 'acme/kiln', number: 3 });

  expect(() =>
    ctx.github.pulls.seed({ repo: 'acme/kiln', number: 3, head: 'a', files: { 'b.txt': 'b' } }),
  ).toThrow('has an issue 3');
});

test('it sorts issues by their comments', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.issues.seed({ repo: 'acme/kiln' });
  ctx.github.issues.seed({ repo: 'acme/kiln' });
  ctx.github.issueComments.seed({ repo: 'acme/kiln', number: 1, body: 'a' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/issues?sort=comments');
  const body = await response.json();

  expect(body).toMatchObject([{ number: 1 }, { number: 2 }]);
});
