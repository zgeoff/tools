import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['a tree from another repo as base_tree', 'trees', 'base_tree'],
  ['a tree from another repo in an entry', 'trees', 'entry'],
  ['a commit of a tree from another repo', 'commits', 'commit'],
])('it answers 422 to %s', async (_title, path, use) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.repos.seed({ fullName: 'acme/shed', private: true, files: { secret: 's' } });

  const sha = ctx.github.branches.read({ repo: 'acme/shed', name: 'main' })?.sha ?? '';
  const tree = ctx.github.commits.read({ repo: 'acme/shed', sha })?.tree ?? '';

  const requests: Readonly<Record<string, unknown>> = {
    base_tree: { base_tree: tree, tree: [] },
    entry: { tree: [{ path: 'taken', mode: '040000', sha: tree }] },
    commit: { message: 'm', tree },
  };

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/${path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(requests[use]),
  });

  expect(response.status).toBe(422);
});

test.each([
  ['deletes a path that does not exist', { path: 'nope', mode: '100644', sha: null }],
  [
    'gives both a sha and content',
    {
      path: 'b.txt',
      mode: '100644',

      // git hash-object gives this sha for "# kiln" and a newline.
      sha: 'dcf5b9fb0bb0aeb48c6540e25a9a99b5c2916c4f',
      content: 'b',
    },
  ],
])('it answers 422 to a tree entry that %s', async (_title, entry) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const base = ctx.github.commits.read({ repo: 'acme/kiln', sha: head })?.tree;

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ base_tree: base, tree: [entry] }),
  });

  expect(response.status).toBe(422);
});
