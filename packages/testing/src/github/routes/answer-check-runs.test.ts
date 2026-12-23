import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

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
