import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it replies in the thread of a comment', async () => {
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
    'https://api.github.com/repos/acme/kiln/pulls/1/comments/1/replies',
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

test('it answers 422 to a reply to a reply, and writes nothing', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, inReplyTo: 1 });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/pulls/1/comments/2/replies',
    {
      method: 'POST',
      headers: { authorization: 'Bearer ghp_mira' },
      body: JSON.stringify({ body: 'done' }),
    },
  );

  expect(response.status).toBe(422);
  expect(ctx.github.reviewComments.list()).toHaveLength(2);
});
