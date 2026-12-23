import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';
import { toNodeID } from '../render/to-node-id.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it turns auto-merge on and off', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const pull = ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 });
  const id = toNodeID('PullRequest', pull?.id ?? 0);

  const enabled = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($id: ID!, $head: GitObjectID!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: SQUASH, expectedHeadOid: $head }) { clientMutationId } }',
      variables: { id, head: pull?.headSHA },
    }),
  });

  const read = await fetch('https://api.github.com/repos/acme/kiln/pulls/1');
  const enabledBody = await enabled.json();
  const readBody = await read.json();

  const disabled = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($id: ID!) { disablePullRequestAutoMerge(input: { pullRequestId: $id }) { clientMutationId } }',
      variables: { id },
    }),
  });

  expect([enabledBody, readBody, disabled.status]).toMatchObject([
    { data: { enablePullRequestAutoMerge: { clientMutationId: null } } },
    { auto_merge: { merge_method: 'squash', enabled_by: { login: 'potter[bot]' } } },
    200,
  ]);

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.autoMerge).toBeNull();
});

test.each([
  ['a draft', { draft: true }, 'Pull request is in draft state'],
  ['a closed pull request', { state: 'closed' as const }, 'Pull request is closed'],
  ['a moved head', {}, 'Head branch was modified. Review and try the merge again.'],
])('it refuses auto-merge for %s', async (_title, changes, message) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write', pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'fire', files: { 'glaze.ts': 'red\n' } });

  const pull = ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, changes);

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($input: EnablePullRequestAutoMergeInput!) { enablePullRequestAutoMerge(input: $input) { clientMutationId } }',
      variables: {
        input: { pullRequestId: toNodeID('PullRequest', pull.id), expectedHeadOid: 'stale' },
      },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ errors: [{ message }] });
});
