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

test('it answers 422 to a tree entry with neither a sha nor content', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { x: 'blue' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const base = ctx.github.commits.read({ repo: 'acme/kiln', sha: head })?.tree;

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ base_tree: base, tree: [{ path: 'x', type: 'blob', mode: '100644' }] }),
  });

  expect(response.status).toBe(422);
});

test('it keeps an empty folder, with the shas git gives, through a base tree', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const emptied = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ tree: [] }),
  });

  const made = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({
      tree: [{ path: 'empty', mode: '040000', sha: '4b825dc642cb6eb9a060e54bf8d69288fbee4904' }],
    }),
  });

  const kept = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ base_tree: 'f4ec99e8174c01eab488469b4c2680500bbb18da', tree: [] }),
  });

  const emptiedBody = await emptied.json();
  const madeBody = await made.json();
  const keptBody = await kept.json();

  // git mktree gives these shas to no entry, and to one folder with no entry.
  expect([emptiedBody, madeBody, keptBody]).toMatchObject([
    { sha: '4b825dc642cb6eb9a060e54bf8d69288fbee4904' },
    { sha: 'f4ec99e8174c01eab488469b4c2680500bbb18da', tree: [{ path: 'empty' }] },
    { sha: 'f4ec99e8174c01eab488469b4c2680500bbb18da', tree: [{ path: 'empty' }] },
  ]);
});

test.each([
  ['without', {}, 403],
  ['with', { workflows: 'write' }, 201],
] as const)(
  'it answers a tree that writes a workflow, %s the workflows permission, with %i',
  async (_title, extra, status) => {
    const ctx = setupTest();
    const app = ctx.github.apps.seed({ slug: 'potter' });

    ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

    ctx.github.installations.seed({
      id: 7,
      appID: app.id,
      repos: ['acme/kiln'],
      permissions: { contents: 'write', ...extra },
    });

    ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

    const response = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
      method: 'POST',
      headers: { authorization: 'Bearer ghs_potter' },
      body: JSON.stringify({
        tree: [{ path: '.github/workflows/fire.yml', mode: '100644', content: 'on: push\n' }],
      }),
    });

    expect(response.status).toBe(status);
  },
);

test('it writes nothing for a tree that lacks the workflows permission', async () => {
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

  await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      tree: [{ path: '.github/workflows/fire.yml', mode: '100644', content: 'blue\n' }],
    }),
  });

  // git hash-object gives this sha for "blue" and a newline.
  const blob = await fetch(
    'https://api.github.com/repos/acme/kiln/git/blobs/24560d9b8c9e940ee4b193aa7268f9164080def4',
  );

  expect(blob.status).toBe(404);
});

test('it refuses a folder put in place of the workflows, without the permission', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'fire.yml': 'on: push\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const sha = ctx.github.commits.read({ repo: 'acme/kiln', sha: head })?.tree;

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ tree: [{ path: '.github/workflows', mode: '040000', sha }] }),
  });

  expect(response.status).toBe(403);
});
