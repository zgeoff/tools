import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test.each([
  ['merge', ['base', 'head']],
  ['squash', ['base']],
  ['rebase', ['base']],
])('it moves the base branch on a %s, with the parents %p', async (method, parents) => {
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

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
  });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  const base = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const known: Readonly<Record<string, string>> = { base, head: pull.headSHA };

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ merge_method: method, sha: pull.headSHA }),
  });

  const bodyJSON = await response.json();

  const body = z.object({ sha: z.string(), merged: z.boolean() }).parse(bodyJSON);
  const commit = ctx.github.commits.read({ repo: 'acme/kiln', sha: body.sha });

  expect([body.merged, commit?.parents, commit?.files]).toStrictEqual([
    true,
    parents.map((parent) => known[parent] ?? ''),
    { 'README.md': '# kiln\n', 'fire.ts': 'hot\n', 'glaze.ts': 'blue\n' },
  ]);

  expect(ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha).toBe(body.sha);

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })).toMatchObject({
    merged: true,
    state: 'closed',
    mergeCommitSHA: body.sha,
    mergedBy: 'potter[bot]',
    baseSHA: base,
  });
});

test('it merges a pull request from a fork', async () => {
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

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    headRepo: 'mira/kiln',
    head: 'glaze',
    files: { 'a.txt': 'a' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  const contents = await fetch('https://api.github.com/repos/acme/kiln/contents/a.txt');

  expect([response.status, contents.status]).toStrictEqual([200, 200]);
});

test('it answers 409 when the head moved', async () => {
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
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ sha: 'f'.repeat(40) }),
  });

  expect(response.status).toBe(409);
});

test.each([
  ['a draft', { draft: true }],
  ['a closed pull request', { state: 'closed' }],
  ['one that is not mergeable', { mergeable: false }],
] as const)('it answers 405 to %s', async (_title, changes) => {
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
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  ctx.github.pulls.update({ repo: 'acme/kiln', number: 1 }, changes);

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test('it needs contents: write to merge', async () => {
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
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.branches.update(
    { repo: 'acme/kiln', name: 'main' },
    { files: { 'fire.ts': 'hot\n' } },
  );

  ctx.github.installations.update(7, { permissions: { pull_requests: 'write' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect([response.status, response.headers.get('x-accepted-github-permissions')]).toStrictEqual([
    403,
    'contents=write',
  ]);
});
