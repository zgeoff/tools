import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lets the owner of a private repo read it', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'Mira/kiln', private: true });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/Mira/kiln', {
    headers: { authorization: 'Bearer ghp_mira' },
  });

  expect(response.status).toBe(200);
});

test('it answers the owner of a repo as its admin', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'mira/kiln' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch(
    'https://api.github.com/repos/mira/kiln/collaborators/mira/permission',
    { headers: { authorization: 'Bearer ghp_mira' } },
  );

  const body = await response.json();

  expect(body).toMatchObject({ permission: 'admin', role_name: 'admin' });
});

test('it keeps the permission that a test seeds for the owner', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'Mira/kiln', private: true });
  ctx.github.collaborators.seed({ repo: 'Mira/kiln', login: 'Mira', permission: 'none' });
  ctx.github.tokens.seed({ token: 'ghp_mira', user: 'mira' });

  const response = await fetch('https://api.github.com/repos/Mira/kiln', {
    headers: { authorization: 'Bearer ghp_mira' },
  });

  expect(response.status).toBe(404);
});
