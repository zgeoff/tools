import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it opens a pull request as the app', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Glaze', head: 'glaze', base: 'main', body: 'why' }),
  });

  expect(response.status).toBe(201);

  expect(ctx.github.pulls.list({ repo: 'acme/kiln' })).toMatchObject([
    { number: 1, title: 'Glaze', body: 'why', user: 'potter[bot]', state: 'open' },
  ]);
});

test.each([
  ['a missing head', 'nope', 'main'],
  ['a missing base', 'glaze', 'nope'],
  ['no commits between them', 'main', 'main'],
  ['one open already', 'taken', 'main'],
])('it answers 422 to a pull request with %s', async (_title, head, base) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'a.txt': 'a' } });
  ctx.github.pulls.seed({ repo: 'acme/kiln', head: 'taken', files: { 'b.txt': 'b' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Glaze', head, base }),
  });

  expect(response.status).toBe(422);
});

test.each([
  ['fork', 'acme/within'],
  ['acme/fork', 'acme/within'],
])('it opens a pull request from the head_repo %s of the same owner', async (headRepo, head) => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'README.md': '# kiln\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { pull_requests: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.repos.seed({ fullName: 'acme/fork', parent: 'acme/kiln' });
  ctx.github.branches.seed({ repo: 'acme/fork', name: 'within', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({
      title: 'Glaze',
      head: head.replace('/', ':'),
      head_repo: headRepo,
      base: 'main',
    }),
  });

  expect(response.status).toBe(201);
  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })?.headRepo).toBe('acme/fork');
});
