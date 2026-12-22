import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { seedInstalledRepo } from '../../test-utils/seed-installed-repo.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it compares two commits that parted, with their files and patches', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  ctx.github.branches.seed({ repo: 'acme/kiln', name: 'glaze', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { files: { 'fire.ts': '' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...glaze');
  const body = await response.json();

  expect(body).toMatchObject({
    status: 'diverged',
    ahead_by: 1,
    behind_by: 1,
    total_commits: 1,
    files: [{ filename: 'glaze.ts', status: 'added', additions: 1, patch: '@@ -0,0 +1 @@\n+blue' }],
  });
});

test('it compares a branch of a fork by its owner', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  ctx.github.pulls.seed({
    repo: 'acme/kiln',
    headRepo: 'mira/kiln',
    head: 'glaze',
    files: { 'glaze.ts': 'blue\n' },
  });

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...mira:glaze');
  const body = await response.json();

  expect(body).toMatchObject({ status: 'ahead', ahead_by: 1 });
});

test('it answers 404 to a comparison with a ref it does not have', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln/compare/main...nope');

  expect(response.status).toBe(404);
});

test('it reads a commit by branch name, with its files and its author', async () => {
  const ctx = setupTest();
  const seeded = seedInstalledRepo(ctx.github);

  const commit = ctx.github.commits.seed({
    repo: 'acme/kiln',
    parents: [seeded.head],
    files: { 'README.md': null },
    authorLogin: 'mira',
    verified: true,
  });

  ctx.github.branches.update({ repo: 'acme/kiln', name: 'main' }, { sha: commit.sha });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/main');
  const body = await response.json();

  expect(body).toMatchObject({
    sha: commit.sha,
    author: { login: 'mira' },
    commit: { verification: { verified: true } },
    stats: { additions: 0, deletions: 1 },
    files: [{ filename: 'README.md', status: 'removed' }],
  });
});

test('it answers 422 for a commit it does not have', async () => {
  const ctx = setupTest();

  seedInstalledRepo(ctx.github);

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/nope');

  expect(response.status).toBe(422);
});

test('it lists the newest check run of each name, for a branch', async () => {
  const ctx = setupTest();
  const seeded = seedInstalledRepo(ctx.github);
  const run = { repo: 'acme/kiln', sha: seeded.head, name: 'unit' };

  ctx.github.checkRuns.seed({ ...run, conclusion: 'failure' });
  ctx.github.checkRuns.seed({ ...run, conclusion: 'success' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/main/check-runs');
  const body = await response.json();

  expect(body).toMatchObject({
    total_count: 1,
    check_runs: [{ name: 'unit', status: 'completed', conclusion: 'success' }],
  });
});

test.each([
  ['failure', 'failure'],
  ['pending', 'pending'],
  ['success', 'success'],
] as const)('it combines a %s status into %s', async (state, combined) => {
  const ctx = setupTest();
  const seeded = seedInstalledRepo(ctx.github);

  ctx.github.statuses.seed({ repo: 'acme/kiln', sha: seeded.head, context: 'unit', state });

  const response = await fetch(
    `https://api.github.com/repos/acme/kiln/commits/${seeded.head}/status`,
  );

  const body = await response.json();

  expect(body).toMatchObject({ state: combined, total_count: 1, statuses: [{ context: 'unit' }] });
});
