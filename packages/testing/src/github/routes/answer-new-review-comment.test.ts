import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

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

test('it refuses a comment on a commit that does not exist', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/comments', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ body: 'why', path: 'glaze.ts', line: 1, commit_id: 'f'.repeat(40) }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.reviewComments.list()).toStrictEqual([]);
});
