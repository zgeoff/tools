import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it answers 405 when both sides changed a path to different content', async () => {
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

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'glaze.ts': 'red' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.mergeable).toBeFalse();
});

test('it answers 405 to a conflict on a pull request seeded as mergeable', async () => {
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
    head: 'glaze',
    files: { 'a.txt': 'blue' },
    mergeable: true,
  });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'a.txt': 'red' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test.each([
  ['a file that the other side makes a folder', 'dir', 'dir/nested'],
  ['a folder that the other side makes a file', 'dir/nested', 'dir'],
])('it answers 405 to %s', async (_title, ours, theirs) => {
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
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze', files: { [theirs]: 'blue' } });
  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { [ours]: 'red' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(405);
});

test('it answers 405 to a rebase that would drop what a merge commit resolved', async () => {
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

  const root = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const commit = { repo: 'acme/kiln', parents: [root] };
  const left = ctx.github.commits.seed({ ...commit, files: { left: 'l' } });
  const right = ctx.github.commits.seed({ ...commit, files: { right: 'r' } });

  const joined = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [left.sha, right.sha],
    files: { right: 'r', resolved: 'by hand' },
  });

  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', sha: joined.sha });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'glaze' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1/merge', {
    method: 'PUT',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ merge_method: 'rebase' }),
  });

  const body = await response.json();

  expect([response.status, body]).toMatchObject([405, { message: "This branch can't be rebased" }]);
});
