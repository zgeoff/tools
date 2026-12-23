import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it lists the newest run of a name from each check suite', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const run = { repo: 'acme/kiln', sha, name: 'build', appID: 15_368 };

  ctx.github.checkRuns.seed({ ...run, id: 1, suiteID: 70, conclusion: 'cancelled' });
  ctx.github.checkRuns.seed({ ...run, id: 2, suiteID: 70, conclusion: 'failure' });
  ctx.github.checkRuns.seed({ ...run, id: 3, suiteID: 71, conclusion: 'success' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/commits/${sha}/check-runs`);
  const body = await response.json();

  expect(body).toMatchObject({
    total_count: 2,
    check_runs: [
      { id: 2, conclusion: 'failure', check_suite: { id: 70 } },
      { id: 3, conclusion: 'success', check_suite: { id: 71 } },
    ],
  });
});

test('it lists every run of a name in a check suite when the client asks for all', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const run = { repo: 'acme/kiln', sha, name: 'build', suiteID: 70 };

  ctx.github.checkRuns.seed({ ...run, id: 1, conclusion: 'failure' });
  ctx.github.checkRuns.seed({ ...run, id: 2, conclusion: 'success' });

  const response = await fetch(
    `https://api.github.com/repos/acme/kiln/commits/${sha}/check-runs?filter=all`,
  );

  const body = await response.json();

  expect(body).toMatchObject({ total_count: 2, check_runs: [{ id: 1 }, { id: 2 }] });
});

test('it puts the runs of one app on a commit in one check suite when the seeds name none', () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const run = { repo: 'acme/kiln', sha };

  ctx.github.checkRuns.seed({ ...run, id: 1, name: 'build', appID: 40 });
  ctx.github.checkRuns.seed({ ...run, id: 2, name: 'lint', appID: 40 });
  ctx.github.checkRuns.seed({ ...run, id: 3, name: 'build', appID: 41 });

  const suites = ctx.github.checkRuns.list().map((listed) => listed.suiteID);

  expect(suites).toStrictEqual([1, 1, 3]);
});

test('it lists the run that completed last, whatever order the runs were seeded in', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const run = { repo: 'acme/kiln', sha, name: 'build' };

  ctx.github.checkRuns.seed({ ...run, conclusion: 'failure', startedAt: '2026-05-02T00:00:00Z' });
  ctx.github.checkRuns.seed({ ...run, conclusion: 'success', startedAt: '2026-05-01T00:00:00Z' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/commits/${sha}/check-runs`);
  const body = await response.json();

  expect(body).toMatchObject({ total_count: 1, check_runs: [{ conclusion: 'failure' }] });
});
