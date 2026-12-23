import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads a release by its id and by its tag', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.releases.seed({ id: 4, repo: 'acme/kiln', tag: 'v1/rc', body: 'first' });

  const byID = await fetch('https://api.github.com/repos/acme/kiln/releases/4');
  const byTag = await fetch('https://api.github.com/repos/acme/kiln/releases/tags/v1/rc');
  const byIDBody = await byID.json();
  const byTagBody = await byTag.json();

  expect(byIDBody).toMatchObject({
    tag_name: 'v1/rc',
    name: 'v1/rc',
    body: 'first',
    target_commitish: 'main',
    url: 'https://api.github.com/repos/acme/kiln/releases/4',
    html_url: 'https://github.com/acme/kiln/releases/tag/v1%2Frc',
  });

  expect(byTagBody).toStrictEqual(byIDBody);
});

test.each([['/releases/9'], ['/releases/tags/v9'], ['/releases/tags/v2'], ['/releases/2']])(
  'it answers 404 to %s without a published release to show',
  async (path) => {
    const ctx = setupTest();

    ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
    ctx.github.releases.seed({ id: 2, repo: 'acme/kiln', tag: 'v2', draft: true });

    const response = await fetch(`https://api.github.com/repos/acme/kiln${path}`);

    expect(response.status).toBe(404);
  },
);

test('it shows a draft to a caller who can write the contents', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'write' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.releases.seed({ id: 2, repo: 'acme/kiln', tag: 'v2', draft: true });

  const response = await fetch('https://api.github.com/repos/acme/kiln/releases/2', {
    headers: { authorization: 'Bearer ghs_potter' },
  });

  const body = await response.json();

  expect(body).toMatchObject({ draft: true, published_at: null });
});

test('it answers 404 for a release of a private repo with no token', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.releases.seed({ id: 2, repo: 'acme/kiln', tag: 'v2' });
  ctx.github.repos.update('acme/kiln', { private: true });

  const response = await fetch('https://api.github.com/repos/acme/kiln/releases/2');

  expect(response.status).toBe(404);
});
