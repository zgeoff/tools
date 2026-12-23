import { expect, test } from 'bun:test';
import { createFakeGitHub } from '@zgeoff/testing/github';
import { network } from './mocks/network.ts';
import { refuseWorkflowWrites } from './refuse-workflow-writes.ts';

function setupTest() {
  const github = createFakeGitHub();

  network.use(...github.handlers);

  refuseWorkflowWrites(github);

  const app = github.apps.seed({});

  const installation = github.installations.seed({
    appID: app.id,
    repos: ['example/a'],
    permissions: { contents: 'write', workflows: 'write' },
  });

  return { github, installation };
}

test.each([
  ['refuses a workflow', '.github/workflows/tea.yml', { contents: 'write' }, 403],
  ['takes another file', 'tea.yml', { contents: 'write' }, 201],
  [
    'takes a workflow with the permission',
    '.github/workflows/tea.yml',
    { contents: 'write', workflows: 'write' },
    201,
  ],
] as const)('it %s in a tree', async (_title, path, permissions, status) => {
  const ctx = setupTest();

  ctx.github.repos.seed({ fullName: 'example/a', files: {} });

  ctx.github.tokens.seed({
    token: 'ghs_tea',
    installationID: ctx.installation.id,
    permissions,
  });

  const response = await fetch('https://api.github.com/repos/example/a/git/trees', {
    method: 'POST',
    headers: { authorization: 'Bearer ghs_tea' },
    body: JSON.stringify({ tree: [{ path, mode: '100644', type: 'blob', content: 'tea' }] }),
  });

  expect(response.status).toBe(status);
});
