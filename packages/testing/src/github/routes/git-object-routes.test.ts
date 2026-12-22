import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it commits through blobs, a tree and a commit, with the shas git gives', async () => {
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

  const blob = await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ content: 'Ymx1ZQo=', encoding: 'base64' }),
  });

  const made = await fetch('https://api.github.com/repos/acme/kiln/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      base_tree: base,
      tree: [
        { path: 'glaze/blue.txt', mode: '100644', content: 'blue\n' },
        { path: 'README.md', mode: '100644', sha: null },
      ],
    }),
  });

  const blobBody = await blob.json();
  const madeJSON = await made.json();

  const tree = z.object({ sha: z.string() }).parse(madeJSON);

  const commit = await fetch('https://api.github.com/repos/acme/kiln/git/commits', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ message: 'glaze it', tree: tree.sha, parents: [head] }),
  });

  const commitBody = await commit.json();

  expect([blob.status, blobBody, made.status]).toMatchObject([
    201,

    // git hash-object gives this sha for "blue" and a newline.
    { sha: '24560d9b8c9e940ee4b193aa7268f9164080def4' },
    201,
  ]);

  expect([commit.status, commitBody]).toMatchObject([
    201,
    { message: 'glaze it', verification: { verified: true }, author: { name: 'Test' } },
  ]);
});

test('it reads a commit, its tree and a blob of it', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const start = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'a/b.txt': 'b' } });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const commit = await fetch(`https://api.github.com/repos/acme/kiln/git/commits/${head}`);
  const tree = await fetch('https://api.github.com/repos/acme/kiln/git/trees/main?recursive=1');
  const listingJSON = await tree.json();

  const entries = z.array(z.looseObject({ path: z.string(), sha: z.string() }));
  const listing = z.looseObject({ tree: entries }).parse(listingJSON);
  const blob = listing.tree.find((entry) => entry.path === 'a/b.txt')?.sha ?? '';

  const content = await fetch(`https://api.github.com/repos/acme/kiln/git/blobs/${blob}`);
  const commitAnswer = await commit.json();

  expect(commitAnswer).toMatchObject({ sha: head, parents: [{ sha: start }] });

  expect(listing).toMatchObject({
    truncated: false,
    tree: [
      { path: 'README.md', type: 'blob', size: 7 },
      { path: 'a', type: 'tree' },
      { path: 'a/b.txt', type: 'blob', size: 1 },
    ],
  });

  const contentAnswer = await content.json();

  expect(contentAnswer).toMatchObject({ encoding: 'base64', content: 'Yg==\n' });
});

test('it gives a blob as bytes to the raw media type', async () => {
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

  const made = await fetch('https://api.github.com/repos/acme/kiln/git/blobs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: '{"content":"wet clay"}',
  });

  const blobJSON = await made.json();

  const blob = z.object({ sha: z.string() }).parse(blobJSON);

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/blobs/${blob.sha}`, {
    headers: { accept: 'application/vnd.github.raw+json' },
  });

  const responseText = await response.text();

  expect(responseText).toBe('wet clay');
});

test('it marks a tree longer than the limit as truncated', async () => {
  const github = createFakeGitHub({ maxTreeEntries: 2 });

  network.use(...github.handlers);
  github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/trees/main');
  const responseAnswer = await response.json();

  expect(responseAnswer).toMatchObject({ truncated: true, tree: [{}, {}] });
});

test.each([
  [`commits/${'f'.repeat(40)}`],
  [`trees/${'f'.repeat(40)}`],
  [`blobs/${'f'.repeat(40)}`],
])('it answers 404 for git/%s', async (path) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/${path}`);

  expect(response.status).toBe(404);
});

test('it answers 409 on a git route of an empty repo', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/trees/main');

  expect(response.status).toBe(409);
});

test.each([
  ['commits', { message: 'm', tree: 'f'.repeat(40) }],
  ['trees', { base_tree: 'f'.repeat(40), tree: [] }],
  ['blobs', { content: '***', encoding: 'base64' }],
  ['trees', { tree: [{ path: 'a.txt', mode: '100644', sha: 'f'.repeat(40) }] }],
])('it answers 422 to a bad new object at git/%s', async (path, request) => {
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

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/${path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(422);
});

test('it answers 404 for a blob of another repo', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.repos.seed({ fullName: 'acme/shed', private: true, files: { secret: 's' } });

  // git hash-object gives this sha for "s".
  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/git/blobs/2f259b79aa7e263f5829bb6e98096e7ec976d998',
  );

  expect(response.status).toBe(404);
});

test('it answers 404 for a tree of another repo', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.repos.seed({ fullName: 'acme/shed', private: true, files: { secret: 's' } });

  const sha = ctx.github.branches.read({ repo: 'acme/shed', name: 'main' })?.sha ?? '';
  const tree = ctx.github.commits.read({ repo: 'acme/shed', sha })?.tree ?? '';

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/trees/${tree}`);

  expect(response.status).toBe(404);
});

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

test('it keeps a blob as seeded when the buffer it came from changes', async () => {
  const ctx = setupTest();

  const bytes = new Uint8Array([0, 255]);

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.bin': bytes } });

  bytes[1] = 1;

  const response = await fetch('https://api.github.com/repos/acme/kiln/contents/a.bin');
  const body = await response.json();

  expect(body).toMatchObject({ content: 'AP8=\n' });
});

test('it keeps a blob when the bytes that a commit read gave change', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({
    fullName: 'acme/kiln',
    files: { 'a.bin': new Uint8Array([0, 255]) },
  });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const read = ctx.github.commits.read({ repo: 'acme/kiln', sha })?.files['a.bin'];

  z.instanceof(Uint8Array).parse(read)[1] = 1;

  expect(ctx.github.commits.read({ repo: 'acme/kiln', sha })?.files).toStrictEqual({
    'a.bin': new Uint8Array([0, 255]),
  });
});
