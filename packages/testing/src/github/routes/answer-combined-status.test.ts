import { expect, test } from 'bun:test';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it combines the newest status of a context, whatever order they were seeded in', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const sha = ctx.github.branches.read({ repo: 'acme/kiln', name: 'main' })?.sha ?? '';
  const status = { repo: 'acme/kiln', sha, context: 'build' };

  ctx.github.statuses.seed({ ...status, state: 'failure', createdAt: '2026-05-02T00:00:00Z' });
  ctx.github.statuses.seed({ ...status, state: 'success', createdAt: '2026-05-01T00:00:00Z' });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/commits/${sha}/status`);
  const body = await response.json();

  expect(body).toMatchObject({ state: 'failure', statuses: [{ state: 'failure' }] });
});

test('it answers 404 for the combined status of a missing ref', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'a.txt': 'a' } });

  const response = await fetch('https://api.github.com/repos/acme/kiln/commits/missing/status');

  expect(response.status).toBe(404);
});
