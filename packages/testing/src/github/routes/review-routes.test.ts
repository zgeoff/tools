import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lists the review comments of a pull request, with each reply', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const root = ctx.github.reviewComments.seed({
    repo: 'acme/kiln',
    number: 1,
    path: 'glaze.ts',
    body: 'why red',
  });

  ctx.github.reviewComments.seed({
    repo: 'acme/kiln',
    number: 1,
    path: 'glaze.ts',
    inReplyTo: root.id,
    body: 'kiln',
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/comments');
  const body = await response.json();

  expect(body).toMatchObject([
    { id: 1, body: 'why red', line: 1, original_line: 1, side: 'RIGHT' },
    { id: 2, body: 'kiln', in_reply_to_id: 1 },
  ]);
});

test('it leaves line out of an outdated comment', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  ctx.github.reviewComments.seed({
    repo: 'acme/kiln',
    number: 1,
    path: 'glaze.ts',
    line: null,
    originalLine: 4,
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/comments');
  const body = await response.json();

  expect(body).toMatchObject([{ original_line: 4 }]);
  expect(body).not.toHaveProperty('0.line');
});

test('it edits a review comment', async () => {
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
  ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, { user: 'mira' });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/comments/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'new' }),
  });

  expect(response.status).toBe(200);
  expect(ctx.github.reviewComments.read(1)?.body).toBe('new');
});

test.each([
  ['GET', '/pulls/9/comments', undefined],
  ['POST', '/pulls/9/comments', '{"body":"a"}'],
  ['POST', '/pulls/1/comments/9/replies', '{"body":"a"}'],
  ['PATCH', '/pulls/comments/9', '{"body":"a"}'],
  ['POST', '/pulls/9/reviews', '{"event":"APPROVE"}'],
])('it answers 404 to %s %s', async (method, path, sent) => {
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
  ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, { user: 'mira' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln${path}`, {
    method,
    headers: { authorization: 'Bearer ghs_potter' },
    ...(sent !== undefined && { body: sent }),
  });

  expect(response.status).toBe(404);
});

test('#seed gives a reply the path of the comment it replies to', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts', line: 1 });

  const reply = ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, inReplyTo: 1 });

  expect([reply.path, reply.line]).toStrictEqual(['glaze.ts', 1]);
});

test('#seed refuses a comment with no path that replies to none', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  expect(() => ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1 })).toThrow(
    'needs a path',
  );
});

test('#seed refuses a reply to a comment of another pull request', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  expect(() =>
    ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'a', inReplyTo: 9 }),
  ).toThrow('no review comment 9');
});

test('it sorts review comments by when they were updated', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red' } });

  const place = { repo: 'acme/kiln', number: 1, path: 'glaze.ts' };

  ctx.github.reviewComments.seed({ ...place, updatedAt: '2026-05-02T00:00:00Z' });
  ctx.github.reviewComments.seed({ ...place, updatedAt: '2026-05-01T00:00:00Z' });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/pulls/1/comments?sort=updated',
  );

  const body = await response.json();

  expect(body).toMatchObject([{ id: 2 }, { id: 1 }]);
});

test.each([
  ['?direction=desc', [1, 2]],
  ['?sort=created&direction=desc', [2, 1]],
])('it lists the review comments of "%s"', async (query, ids) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red' } });

  const place = { repo: 'acme/kiln', number: 1, path: 'glaze.ts' };

  ctx.github.reviewComments.seed({ ...place, createdAt: '2026-05-01T00:00:00Z' });
  ctx.github.reviewComments.seed({ ...place, createdAt: '2026-05-02T00:00:00Z' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/pulls/1/comments${query}`);
  const body = await response.json();

  expect(body).toMatchObject(ids.map((id) => ({ id })));
});

test('it lists review comments with no sort by id, whatever order they were seeded in', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });
  ctx.github.reviewComments.seed({ id: 20, repo: 'acme/kiln', number: 1, path: 'glaze.ts' });
  ctx.github.reviewComments.seed({ id: 10, repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/pulls/1/comments?direction=desc',
  );

  const body = await response.json();

  expect(body).toMatchObject([{ id: 10 }, { id: 20 }]);
});
