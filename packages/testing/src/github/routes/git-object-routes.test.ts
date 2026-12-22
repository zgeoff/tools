import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { seedInstalledRepo } from '../../test-utils/seed-installed-repo.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it commits through blobs, a tree and a commit, with the shas git gives', async () => {
  const ctx = setupTest();
  const seeded = seedInstalledRepo(ctx.github);
  const base = ctx.github.commits.read({ repo: 'acme/kiln', sha: seeded.head })?.tree;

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
    body: JSON.stringify({ message: 'glaze it', tree: tree.sha, parents: [seeded.head] }),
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
  const seeded = seedInstalledRepo(ctx.github);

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

  expect(commitAnswer).toMatchObject({ sha: head, parents: [{ sha: seeded.head }] });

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

  seedInstalledRepo(ctx.github);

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

  seedInstalledRepo(ctx.github);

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

  seedInstalledRepo(ctx.github);

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/${path}`, {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(422);
});
