import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { seedInstalledRepo } from '../../test-utils/seed-installed-repo.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads a repo', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln');
  const body = await response.json();

  expect(body).toMatchObject({
    full_name: 'acme/kiln',
    default_branch: 'main',
    private: false,
    owner: { login: 'acme' },
    html_url: 'https://github.com/acme/kiln',
  });
});

test('it reads a branch with its classic protection', async () => {
  const ctx = setupTest();
  const seeded = seedInstalledRepo(ctx.github);

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { requiredChecks: ['unit'] });

  const response = await fetch('https://api.github.com/repos/acme/kiln/branches/main');
  const body = await response.json();

  expect(body).toMatchObject({
    commit: { sha: seeded.head },
    protected: true,
    protection: { required_status_checks: { contexts: ['unit'], checks: [{ context: 'unit' }] } },
  });
});

test('it reads a branch whose name holds a slash', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze/blue' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/branches/glaze%2Fblue');
  const body = await response.json();

  expect(body).toMatchObject({ name: 'glaze/blue', protected: false });
});

test('it answers 404 for a branch it does not have', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln/branches/nope');

  expect(response.status).toBe(404);
});

test('it lists the rules of a branch', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  ctx.github.branchRules.seed({ repo: 'acme/kiln', branch: 'main', type: 'deletion' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/rules/branches/main');
  const body = await response.json();

  expect(body).toStrictEqual([
    {
      type: 'deletion',
      parameters: {},
      ruleset_source_type: 'Repository',
      ruleset_source: 'acme/kiln',
      ruleset_id: 1,
    },
  ]);
});

test.each([
  ['maintain', 'write'],
  ['triage', 'read'],
  ['admin', 'admin'],
] as const)('it answers a %s collaborator with the permission %s', async (role, permission) => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  ctx.github.collaborators.seed({ repo: 'acme/kiln', login: 'mira', permission: role });

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/collaborators/mira/permission',
    { headers: { authorization: 'Bearer ghs_potter' } },
  );

  const body = await response.json();

  expect(body).toMatchObject({ permission, role_name: role, user: { login: 'mira' } });
});

test.each([
  ['a login that is no user', { authorization: 'Bearer ghs_potter' }, 404],
  ['a caller with no token', {}, 401],
])('it refuses a collaborator lookup for %s', async (_title, sent, status) => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  const response = await fetch(
    'https://api.github.com/repos/acme/kiln/collaborators/nobody/permission',
    { headers: sent },
  );

  expect(response.status).toBe(status);
});
