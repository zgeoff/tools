import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads the ref of a branch', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/ref/heads/main');
  const body = await response.json();

  expect(body).toMatchObject({ ref: 'refs/heads/main', object: { sha: head } });
});

test.each([
  ['a missing branch', { files: { 'a.txt': 'a' } }, 404],
  ['an empty repo', {}, 409],
])('it answers the ref of %s with %i', async (_title, files, status) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', ...files });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/ref/heads/nope');

  expect(response.status).toBe(status);
});

test('it lists the refs that start with a prefix', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'try/two' });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'try/one' });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/git/matching-refs/heads/try/',
  );

  const body = await response.json();

  expect(body).toMatchObject([{ ref: 'refs/heads/try/one' }, { ref: 'refs/heads/try/two' }]);
});

test('it creates a branch from a ref', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ ref: 'refs/heads/glaze', sha: head }),
  });

  expect(response.status).toBe(201);
  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: 'glaze' })?.sha).toBe(head);
});

test.each([
  ['Reference already exists', 'refs/heads/main', null],
  ['Object does not exist', 'refs/heads/glaze', 'f'.repeat(40)],
  ['Reference name must start with refs/heads/', 'refs/tags/v1', null],
])('it refuses a new ref with 422 %s', async (message, ref, sha) => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ ref, sha: sha ?? head }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([422, { message }]);
});

test.each([
  ['refuses', false, 422],
  ['takes', true, 200],
])('it %s an update that is not a fast forward when force is %p', async (_verb, force, status) => {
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

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs/heads/main', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ sha: head, force }),
  });

  expect(response.status).toBe(status);
});

test('it deletes a branch, and closes its pull request', async () => {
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
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs/heads/glaze', {
    method: 'DELETE',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  const again = await fetch('https://api.github.com/repos/acme/kiln/git/refs/heads/glaze', {
    method: 'DELETE',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect([response.status, again.status]).toStrictEqual([204, 422]);
  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.state).toBe('closed');
});

test('it answers 422 to a delete of the default branch', async () => {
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

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs/heads/main', {
    method: 'DELETE',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(422);
  expect(ctx.github.branches.list({ repo: 'acme/kiln' })).toMatchObject([{ name: 'main' }]);
});

test.each(['PATCH', 'DELETE'])(
  'it answers 409 to a %s of a ref of an empty repo',
  async (method) => {
    const ctx = setupTest();

    ctx.github.repos.seed({ fullName: 'acme/kiln' });
    ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
    ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

    const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs/heads/main', {
      method,
      headers: { authorization: 'Bearer ghp_mira' },
      body: JSON.stringify({ sha: 'f'.repeat(40) }),
    });

    expect(response.status).toBe(409);
  },
);

test('it creates no first branch on a repo with a commit and no branch', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln' });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const commit = ctx.github.commits.seed({ repo: 'acme/kiln', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ ref: 'refs/heads/main', sha: commit.sha }),
  });

  expect(response.status).toBe(409);
  expect(ctx.github.branches.list()).toStrictEqual([]);
});

test('it answers 422 to a branch name that git rejects', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const head = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ ref: 'refs/heads/bad..name', sha: head }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.branches.list()).toHaveLength(1);
});

test.each([
  ['under a branch', 'topic', 'topic/nested'],
  ['above a branch', 'topic/nested', 'topic'],
])('it answers 422 to a new branch %s', async (_title, existing, name) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });
  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: 'write' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: existing });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha;

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/refs', {
    method: 'POST',
    headers: { authorization: 'Bearer ghp_mira' },
    body: JSON.stringify({ ref: `refs/heads/${name}`, sha }),
  });

  expect(response.status).toBe(422);
  expect(ctx.github.branches.read({ repo: 'acme/kiln', name })).toBeUndefined();
});

test('it reads the ref of a tag', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const tag = ctx.github.tags.seed({ repo: 'acme/kiln', name: 'release/v1' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/ref/tags/release/v1');
  const body: unknown = await response.json();

  expect(body).toStrictEqual({
    ref: 'refs/tags/release/v1',
    node_id: expect.any(String),
    url: 'https://api.github.com/repos/acme/kiln/git/refs/tags/release/v1',
    object: {
      type: 'commit',
      sha: tag.sha,
      url: `https://api.github.com/repos/acme/kiln/git/commits/${tag.sha}`,
    },
  });
});

test('it lists the tag refs that start with a prefix', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const second = ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v2' });
  const first = ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });

  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'old' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/git/matching-refs/tags/v');
  const body: unknown = await response.json();

  const api = 'https://api.github.com/repos/acme/kiln/git';

  expect(body).toStrictEqual(
    [first, second].map((tag) => ({
      ref: `refs/tags/${tag.name}`,
      node_id: expect.any(String),
      url: `${api}/refs/tags/${tag.name}`,
      object: { type: 'commit', sha: tag.sha, url: `${api}/commits/${tag.sha}` },
    })),
  );
});

test.each([
  ['the ref of a missing tag', 'ref/tags/nope', false, 404],
  ['a tag of a private repo and no token', 'ref/tags/v1', true, 404],
  ['the tags of a private repo and no token', 'matching-refs/tags/', true, 404],
])('it answers %s with the status', async (_title, path, isPrivate, status) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', private: isPrivate, files: { 'a.txt': 'a' } });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'v1' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/git/${path}`);

  expect(response.status).toBe(status);
});

test('it gives a branch and a tag different node ids when their names could be read as one', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'tags/season' });
  ctx.github.tags.seed({ repo: 'acme/kiln', name: 'season' });

  const api = 'https://api.github.com/repos/acme/kiln/git/ref';
  const schema = z.object({ node_id: z.string() });

  const ids = await Promise.all(
    ['heads/tags/season', 'tags/season'].map(async (ref) => {
      const response = await fetch(`${api}/${ref}`);
      const body: unknown = await response.json();

      return schema.parse(body).node_id;
    }),
  );

  expect(new Set(ids).size).toBe(2);
});
