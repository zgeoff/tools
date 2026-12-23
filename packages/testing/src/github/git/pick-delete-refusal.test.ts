import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';
import { toNodeID } from '../render/to-node-id.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it refuses to delete a branch under a deletion rule, over REST', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze' });
  ctx.github.branchRules.seed({ repo: 'acme/kiln', branch: 'glaze', type: 'deletion' });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs/heads/glaze', {
    method: 'DELETE',
    headers: { authorization: 'Bearer ghp_mira' },
  });

  expect(response.status).toBe(422);
  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: 'glaze' })?.name).toBe('glaze');
});

test('it refuses to delete a branch under a deletion rule, over GraphQL', async () => {
  const ctx = setupTest();
  const repo = ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze' });
  ctx.github.branchRules.seed({ repo: 'acme/kiln', branch: 'glaze', type: 'deletion' });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: {
        input: {
          repositoryId: toNodeID('Repository', repo.id),
          refUpdates: [{ name: 'refs/heads/glaze', afterOid: '0'.repeat(40) }],
        },
      },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ errors: [{ type: 'UNPROCESSABLE' }] });
  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: 'glaze' })?.name).toBe('glaze');
});
