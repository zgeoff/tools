import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { z } from 'zod';
import { createGitHubClient, readJSON, runGraphQL } from '../repo-sync/central/github-client.ts';
import { mintInstallationToken } from '../repo-sync/central/mint-installation-token.ts';
import { createStubGitHub } from './create-stub-github.ts';

function setupTest() {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKey = pair.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const github = createStubGitHub({ clientID: 'Iv1.tea', slug: 'tea-bot', publicKey });

  const minter = {
    fetch,
    credentials: { clientID: 'Iv1.tea', privateKey },
    readNowSeconds: () => 1_000_000,
  };

  const permissions = { contents: 'write' } as const;

  const readClient = async (repo: string) => {
    const minted = await mintInstallationToken(minter, { repo, permissions });

    return createGitHubClient({ token: minted.token, fetch });
  };

  return { github, minter, readClient };
}

test('it answers a repo read only to a token minted for that repo', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });
  ctx.github.addRepo('example/b', { files: { 'b.txt': 'b' } });

  const client = await ctx.readClient('example/a');
  const own = await client.request('GET', '/repos/example/a');
  const other = await client.request('GET', '/repos/example/b');

  expect([own.status, other.status]).toStrictEqual([200, 404]);
});

test('it refuses a JWT signed with another key', async () => {
  const ctx = setupTest();
  const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privateKey = stranger.privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();

  ctx.github.addRepo('example/a', { files: {} });

  const minting = mintInstallationToken(
    { ...ctx.minter, credentials: { clientID: 'Iv1.tea', privateKey } },
    { repo: 'example/a', permissions: { contents: 'write' } },
  );

  await expect(minting).rejects.toThrow('answered 401');
});

test('it refuses a ref update that names a head the branch no longer has', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });
  ctx.github.pushByHand('example/a', { branch: 'topic', files: { 'a.txt': 'edited' } });

  const client = await ctx.readClient('example/a');

  const updating = runGraphQL(
    client,
    'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
    {
      input: {
        repositoryId: 'R_example/a',
        refUpdates: [
          { name: 'refs/heads/topic', beforeOid: 'stale', afterOid: 'new', force: true },
        ],
      },
    },
  );

  await expect(updating).rejects.toThrow('is not at stale');
});

test('it compares a branch with main by the commits that only the branch holds', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });
  ctx.github.pushByHand('example/a', { branch: 'topic', files: { 'a.txt': 'edited' } });

  const client = await ctx.readClient('example/a');

  const commitSchema = z.object({ author: z.object({ login: z.string() }) });

  const compared = await readJSON(
    client,
    '/repos/example/a/compare/main...topic',
    z.object({ commits: z.array(commitSchema) }),
  );

  expect(compared.commits.map((commit) => commit.author.login)).toStrictEqual(['someone']);
});

test('it answers a recursive tree read as truncated for a repo that truncates', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', {
    files: { 'a.txt': 'a', 'dir/b.txt': 'b' },
    truncatesTrees: true,
  });

  const client = await ctx.readClient('example/a');

  const shaSchema = z.object({ sha: z.string() });

  const head = await readJSON(
    client,
    '/repos/example/a/git/ref/heads/main',
    z.object({ object: shaSchema }),
  );

  const commit = await readJSON(
    client,
    `/repos/example/a/git/commits/${head.object.sha}`,
    z.object({ tree: shaSchema }),
  );

  const tree = await readJSON(
    client,
    `/repos/example/a/git/trees/${commit.tree.sha}?recursive=1`,
    z.object({ truncated: z.boolean() }),
  );

  expect(tree.truncated).toBe(true);
});

test('it calls a listener with each request before it answers', async () => {
  const ctx = setupTest();
  const seen: string[] = [];

  ctx.github.addRepo('example/a', { files: {} });

  ctx.github.onRequest((request) => {
    seen.push(`${request.method} ${request.path}`);
  });

  const client = await ctx.readClient('example/a');

  await client.request('GET', '/repos/example/a');

  expect(seen).toContain('GET /repos/example/a');
});

test('it refuses a write that the token was minted without the permission for', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });

  const minted = await mintInstallationToken(ctx.minter, {
    repo: 'example/a',
    permissions: { contents: 'read', pull_requests: 'write' },
  });

  const client = createGitHubClient({ token: minted.token, fetch });

  const blob = await client.request('POST', '/repos/example/a/git/blobs', {
    content: 'YQ==',
    encoding: 'base64',
  });

  expect(blob.status).toBe(403);
});

test('it refuses a tree that writes a workflow to a token with no workflows permission', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });

  const client = await ctx.readClient('example/a');

  const tree = await client.request('POST', '/repos/example/a/git/trees', {
    base_tree: 'none',
    tree: [{ path: '.github/workflows/tea.yml', mode: '100644', type: 'blob', sha: null }],
  });

  expect(tree.status).toBe(403);
});

test('it refuses a GraphQL ref update on a repo the token was not minted for', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });
  ctx.github.addRepo('example/b', { files: { 'b.txt': 'b' } });

  const head = ctx.github.readBranchHead('example/b', 'main') ?? '';

  const client = await ctx.readClient('example/a');

  const updating = runGraphQL(
    client,
    'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
    {
      input: {
        repositoryId: 'R_example/b',
        refUpdates: [{ name: 'refs/heads/main', beforeOid: head, afterOid: head, force: true }],
      },
    },
  );

  await expect(updating).rejects.toThrow('bad updateRefs input');
});

test('it refuses a GraphQL ref update from a token without the contents permission', async () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'a' } });

  const minted = await mintInstallationToken(ctx.minter, {
    repo: 'example/a',
    permissions: { pull_requests: 'write' },
  });

  const head = ctx.github.readBranchHead('example/a', 'main') ?? '';
  const client = createGitHubClient({ token: minted.token, fetch });

  const updating = runGraphQL(
    client,
    'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }',
    {
      input: {
        repositoryId: 'R_example/a',
        refUpdates: [{ name: 'refs/heads/main', beforeOid: head, afterOid: head, force: true }],
      },
    },
  );

  await expect(updating).rejects.toThrow('contents write');
});

test('it rewrites the title and body of a pull request by hand', () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: {} });
  ctx.github.openPullRequest('example/a', { head: 'topic', base: 'main' });
  ctx.github.editPullRequestText('example/a', 1, { title: 'mine', body: 'my text' });

  expect(ctx.github.readPulls('example/a')[0]).toMatchObject({ title: 'mine', body: 'my text' });
});

test('it names a blob as git does', () => {
  const ctx = setupTest();

  ctx.github.addRepo('example/a', { files: { 'a.txt': 'hello\n' } });

  expect(ctx.github.readBlobSha('example/a', 'heads/main', 'a.txt')).toBe(
    'ce013625030ba8dba906f756967f9e9ca394464a',
  );
});
