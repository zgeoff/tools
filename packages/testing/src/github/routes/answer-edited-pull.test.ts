import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it edits a pull request, and keeps the head it closed with', async () => {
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

  const pull = ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
    title: 'Glaze',
    labels: ['wet'],
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify({ title: 'Reglaze', body: 'again', state: 'closed' }),
  });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'glaze' }, { files: { 'b.txt': 'b' } });

  expect(response.status).toBe(200);

  expect(ctx.github.pulls.read({ repo: 'acme/kiln', number: 1 })).toMatchObject({
    title: 'Reglaze',
    body: 'again',
    state: 'closed',
    headSHA: pull.headSHA,
  });
});

test.each([
  ['a reopened merged pull request', { state: 'open' }],
  ['a missing base', { base: 'nope' }],
])('it answers 422 to %s', async (_title, request) => {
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

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    head: 'glaze',
    files: { 'a.txt': 'a' },
    merged: true,
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/pulls/1', {
    method: 'PATCH',
    headers: { authorization: 'Bearer ghs_potter' },
    body: JSON.stringify(request),
  });

  expect(response.status).toBe(422);
});
