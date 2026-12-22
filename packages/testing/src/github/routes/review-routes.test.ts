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

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/pulls/1/comments?direction=desc',
  );

  const body = await response.json();

  expect(body).toMatchObject([{ original_line: 4 }]);
  expect(body).not.toHaveProperty('0.line');
});

test('it comments on a line of the diff, and opens a thread', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/comments', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      body: 'why',
      path: 'glaze.ts',
      line: 1,
      commit_id: ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.headSHA,
    }),
  });

  expect(response.status).toBe(201);
  expect(ctx.github.reviewThreads.list()).toMatchObject([{ rootCommentID: 1, isResolved: false }]);
});

test('it comments on a whole file', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/comments', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      body: 'why',
      path: 'glaze.ts',
      subject_type: 'file',
      commit_id: ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.headSHA,
    }),
  });

  expect(response.status).toBe(201);
  expect(ctx.github.reviewComments.list()).toMatchObject([{ line: null }]);
});

test.each([
  ['a line outside the patch', { path: 'glaze.ts', line: 7 }],
  ['a file the pull request leaves alone', { path: 'other.ts', line: 1 }],
  ['a start line outside the patch', { path: 'glaze.ts', line: 1, start_line: 9 }],
  ['no line', { path: 'glaze.ts' }],
])('it answers 422 to a review comment on %s', async (_title, place) => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/comments', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'why', commit_id: 'abc', ...place }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.reviewComments.list()).toStrictEqual([]);
});

test('it replies in the thread of a comment, even to a reply', async () => {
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
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts', inReplyTo: 1 });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/pulls/1/comments/2/replies',
    {
      method: 'POST',
      headers: { authorization: 'Bearer ghs_potter' },
      body: JSON.stringify({ body: 'done' }),
    },
  );

  expect(response.status).toBe(201);
  expect(ctx.github.reviewComments.read(3)).toMatchObject({ inReplyTo: 1, author: 'potter[bot]' });
  expect(ctx.github.reviewThreads.list()).toHaveLength(1);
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

test('it submits a review with its comments', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/reviews', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      event: 'REQUEST_CHANGES',
      body: 'two notes',
      comments: [
        { path: 'glaze.ts', line: 1, body: 'red' },
        { path: 'glaze.ts', line: 1, side: 'LEFT', body: 'blue' },
      ],
    }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([200, { state: 'CHANGES_REQUESTED' }]);

  expect(ctx.github.reviewComments.list({ reviewID: 1 })).toMatchObject([
    { body: 'red', side: 'RIGHT' },
    { body: 'blue', side: 'LEFT' },
  ]);

  expect(ctx.github.reviews.list()).toMatchObject([
    { event: 'REQUEST_CHANGES', body: 'two notes', author: 'potter[bot]' },
  ]);
});

test('it keeps a review with no event pending', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/reviews', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({}),
  });

  const body = await response.json();

  expect(body).toMatchObject({ state: 'PENDING' });
  expect(body).not.toHaveProperty('submitted_at');
});

test.each([
  [
    'a comment outside the diff',
    { event: 'COMMENT', comments: [{ path: 'glaze.ts', line: 9, body: 'a' }] },
  ],
  ['nothing to say', { event: 'COMMENT' }],
])('it answers 422 to a review with %s, and writes nothing', async (_title, review) => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/reviews', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(review),
  });

  expect(response.status).toBe(422);
  expect([ctx.github.reviews.list(), ctx.github.reviewComments.list()]).toStrictEqual([[], []]);
});

test("it answers 422 to an approval of the caller's own pull request", async () => {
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
  ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, { user: 'potter[bot]' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/reviews', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ event: 'APPROVE' }),
  });

  expect(response.status).toBe(422);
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
