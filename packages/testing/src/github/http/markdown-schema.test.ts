import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return {
    github,
    listTexts: () =>
      [
        github.pulls.list(),
        github.issues.list(),
        github.reviews.list(),
        github.reviewComments.list(),
        github.issueComments.list(),
      ].map((records) => records.map((record) => record.body)),
  };
}

test.each([
  ['POST', '/pulls', { title: 'Glaze', head: 'glaze', base: 'main' }],
  ['PATCH', '/pulls/1', {}],
  ['POST', '/pulls/1/comments', { path: 'a.txt', line: 1, commit_id: 'b'.repeat(40) }],
  ['POST', '/pulls/1/comments/5/replies', {}],
  ['PATCH', '/pulls/comments/5', {}],
  ['POST', '/pulls/1/reviews', { event: 'COMMENT' }],
  ['POST', '/issues', { title: 'Crack' }],
  ['POST', '/issues/1/comments', {}],
  ['PATCH', '/issues/comments/6', {}],
])('it refuses a %s of %s with a body over 65,536 characters', async (method, path, fields) => {
  const ctx = setupTest();
  const repo = 'mira/kiln';

  ctx.github.repos.seed({ fullName: repo, files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo, body: 'short', files: { 'a.txt': 'b' } });
  ctx.github.reviewComments.seed({ id: 5, repo, number: 1, path: 'a.txt', body: 'short' });
  ctx.github.issueComments.seed({ id: 6, repo, number: 1, body: 'short' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const before = ctx.listTexts();

  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ ...fields, body: 'x'.repeat(65_537) }),
  });

  const answer = await response.json();

  expect([response.status, answer]).toMatchObject([422, { message: 'Invalid request: body' }]);
  expect(ctx.listTexts()).toStrictEqual(before);
});

test('it takes a body of 65,536 characters', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'mira/kiln', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'mira/kiln' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/mira/kiln/pulls/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ body: 'x'.repeat(65_536) }),
  });

  expect(response.status).toBe(200);
});
