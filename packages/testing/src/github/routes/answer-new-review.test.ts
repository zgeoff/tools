import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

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

test('it refuses a review of a commit that does not exist', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/reviews', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ event: 'COMMENT', body: 'why', commit_id: 'f'.repeat(40) }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.reviews.list()).toStrictEqual([]);
});
