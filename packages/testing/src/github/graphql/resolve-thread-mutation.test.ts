import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it leaves a thread as it was when the mutation is skipped', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red' } });
  ctx.github.reviewComments.seed({ repo: 'acme/kiln', number: 1, path: 'glaze.ts' });

  const id = ctx.github.reviewThreads.list()[0]?.id;

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query: `mutation($id: ID!, $skip: Boolean = true) {
        resolveReviewThread(input: { threadId: $id }) @skip(if: $skip) { thread { id } }
      }`,
      variables: { id },
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: {} });
  expect(ctx.github.reviewThreads.list()).toMatchObject([{ isResolved: false }]);
});
