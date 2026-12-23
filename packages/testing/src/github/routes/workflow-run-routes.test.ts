import { expect, test } from 'bun:test';
import { z } from 'zod';
import { network } from '../../test-utils/mocks/network.ts';
import { createFakeGitHub } from '../create-fake-github.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  return { github };
}

test('it reads one workflow run', async () => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });
  ctx.github.workflowRuns.seed({ id: 8, repo: 'acme/kiln', conclusion: 'success' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/actions/runs/8');
  const body = await response.json();

  expect(body).toMatchObject({
    status: 'completed',
    conclusion: 'success',
    head_branch: 'main',
    head_commit: { message: 'init' },
    path: '.github/workflows/main.yml',
    run_number: 1,
  });
});

test.each([
  ['main.yml/runs', [3, 2, 1]],
  ['1/runs?branch=glaze', [2]],
  ['main.yml/runs?event=schedule', [3]],
  ['main.yml/runs?status=failure', [1]],
  ['main.yml/runs?head_sha=abc', [2]],
  ['main.yml/runs?created=%3E%3D2026-05-02', [3, 2]],
  ['main.yml/runs?per_page=1&page=2', [2]],
])('it lists the runs of a workflow at %s', async (path, ids) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.workflowRuns.seed({
    repo: 'acme/kiln',
    conclusion: 'failure',
    createdAt: '2026-05-01T10:00:00Z',
  });

  ctx.github.workflowRuns.seed({
    repo: 'acme/kiln',
    branch: 'glaze',
    sha: 'abc',
    createdAt: '2026-05-02T10:00:00Z',
  });

  ctx.github.workflowRuns.seed({
    repo: 'acme/kiln',
    event: 'schedule',
    createdAt: '2026-05-03T10:00:00Z',
  });

  const response = await fetch(`https://api.github.com/repos/acme/kiln/actions/workflows/${path}`);
  const bodyJSON = await response.json();

  const runSchema = z.object({ id: z.number() });
  const body = z.object({ workflow_runs: z.array(runSchema) }).parse(bodyJSON);

  expect(body.workflow_runs.map((run) => run.id)).toStrictEqual(ids);
});

test.each([['/actions/runs/9'], ['/actions/workflows/nope.yml/runs']])(
  'it answers 404 to %s',
  async (path) => {
    const ctx = setupTest();

    ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

    const response = await fetch(`https://api.github.com/repos/acme/kiln${path}`);

    expect(response.status).toBe(404);
  },
);

test('it answers 403 for a private repo to a token without actions', async () => {
  const ctx = setupTest();
  const app = ctx.github.apps.seed({ slug: 'potter' });

  ctx.github.repos.seed({ fullName: 'acme/kiln', files: { 'glaze.ts': 'blue\n' } });

  ctx.github.installations.seed({
    id: 7,
    appID: app.id,
    repos: ['acme/kiln'],
    permissions: { contents: 'read' },
  });

  ctx.github.tokens.seed({ token: 'ghs_potter', installationID: 7 });
  ctx.github.repos.update('acme/kiln', { private: true });
  ctx.github.workflowRuns.seed({ id: 8, repo: 'acme/kiln' });

  const response = await fetch('https://api.github.com/repos/acme/kiln/actions/runs/8', {
    headers: { authorization: 'Bearer ghs_potter' },
  });

  expect(response.status).toBe(403);
});
