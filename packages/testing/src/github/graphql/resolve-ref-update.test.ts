import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';
import { toNodeID } from '../render/to-node-id.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it moves, creates and deletes branches together', async () => {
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

  const main = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha;
  const fire = ctx.github.branches.read({ repo: 'acme/kiln', name: 'fire' })?.sha;

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: {
        input: {
          repositoryId: toNodeID('Repository', 1),
          refUpdates: [
            { name: 'refs/heads/main', beforeOid: main, afterOid: fire },
            { name: 'refs/heads/kept', beforeOid: '0'.repeat(40), afterOid: main },
            { name: 'refs/heads/fire', afterOid: '0'.repeat(40) },
          ],
        },
      },
    }),
  });

  const body = await response.json();

  expect(body).toStrictEqual({ data: { updateRefs: { clientMutationId: null } } });

  expect(ctx.github.branches.list().map((branch) => [branch.name, branch.sha])).toStrictEqual([
    ['main', fire ?? ''],
    ['kept', main ?? ''],
  ]);

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.state).toBe('closed');
});

test.each([
  ['a stale head', { name: 'refs/heads/main', beforeOid: 'stale', afterOid: 'abc' }],
  ['no branch ref', { name: 'refs/tags/v1', afterOid: 'abc' }],
  ['an unknown commit', { name: 'refs/heads/main', afterOid: 'nope' }],
  ['a rewind with no force', { name: 'refs/heads/main', afterOid: 'abc' }],
  ['the default branch deleted', { name: 'refs/heads/main', afterOid: '0'.repeat(40) }],
  ['a missing branch deleted', { name: 'refs/heads/nope', afterOid: '0'.repeat(40) }],
])('it refuses a ref update with %s, and moves nothing', async (_title, update) => {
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
  ctx.github.commits.seed({ repo: 'acme/kiln', sha: 'abc', files: { 'a.txt': 'a' } });

  const before = ctx.github.branches.list();

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: { input: { repositoryId: toNodeID('Repository', 1), refUpdates: [update] } },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ data: { updateRefs: null }, errors: [{ type: 'UNPROCESSABLE' }] });
  expect(ctx.github.branches.list()).toStrictEqual(before);
});

test.each([
  ['a name git rejects', { 'a.txt': 'a' }, 'refs/heads/bad..name'],
  ['a first branch on a repo with no branch', undefined, 'refs/heads/main'],
])('it creates no ref for %s', async (_title, files, name) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', ...(files && { files }) });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const commit = ctx.github.commits.seed({ repo: 'acme/kiln', files: { 'b.txt': 'b' } });
  const before = ctx.github.branches.list();

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: {
        input: {
          repositoryId: toNodeID('Repository', 1),
          refUpdates: [{ name, afterOid: commit.sha }],
        },
      },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ data: { updateRefs: null }, errors: [{ type: 'UNPROCESSABLE' }] });
  expect(ctx.github.branches.list()).toStrictEqual(before);
});

test.each([
  ['name', (sha: string) => ({ name: ['refs/heads/new'], afterOid: sha })],
  ['afterOid', (sha: string) => ({ name: 'refs/heads/new', afterOid: [sha] })],
  ['beforeOid', (sha: string) => ({ name: 'refs/heads/new', beforeOid: ['0'], afterOid: sha })],
])('it creates no ref when %s is an array', async (_field, buildUpdate) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: {
        input: { repositoryId: toNodeID('Repository', 1), refUpdates: [buildUpdate(sha)] },
      },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ data: { updateRefs: null }, errors: [{ type: 'UNPROCESSABLE' }] });
  expect(ctx.github.branches.list()).toHaveLength(1);
});

test.each([
  ['under a branch', ['held/nested']],
  ['above a branch', ['deep']],
  ['under another of the same request', ['topic', 'topic/nested']],
])('it creates no ref for a name %s', async (_title, names) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'held' });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'deep/nested' });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha;
  const before = ctx.github.branches.list();

  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      query:
        'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
      variables: {
        input: {
          repositoryId: toNodeID('Repository', 1),
          refUpdates: names.map((name) => ({ name: `refs/heads/${name}`, afterOid: sha })),
        },
      },
    }),
  });

  const body = await response.json();

  expect(body).toMatchObject({ data: { updateRefs: null }, errors: [{ type: 'UNPROCESSABLE' }] });
  expect(ctx.github.branches.list()).toStrictEqual(before);
});
