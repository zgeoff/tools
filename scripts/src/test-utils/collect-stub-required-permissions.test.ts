import { expect, test } from 'bun:test';
import { collectStubRequiredPermissions } from './collect-stub-required-permissions.ts';

test.each<{ method: string; target: string; text: string; needs: string[] }>([
  { method: 'GET', target: '/git/ref/heads/main', text: 'null', needs: [] },
  { method: 'POST', target: '/git/commits', text: '{}', needs: ['contents'] },
  { method: 'DELETE', target: '/git/refs/heads/topic', text: 'null', needs: ['contents'] },
  { method: 'POST', target: '/pulls', text: '{}', needs: ['pull_requests'] },
  { method: 'PATCH', target: '/pulls/3', text: '{}', needs: ['pull_requests'] },
  {
    method: 'POST',
    target: '/git/trees',
    text: '{"tree":[{"path":".github/workflows/tea.yml"}]}',
    needs: ['contents', 'workflows'],
  },
  {
    method: 'POST',
    target: '/git/trees',
    text: '{"tree":[{"path":"tea.txt"}]}',
    needs: ['contents'],
  },
  { method: 'POST', target: 'mutation { updateRefs }', text: '{}', needs: ['contents'] },
  {
    method: 'POST',
    target: 'mutation { enablePullRequestAutoMerge }',
    text: '{}',
    needs: ['pull_requests'],
  },
])('it asks $method $target for $needs', (row) => {
  expect(
    collectStubRequiredPermissions({ method: row.method, target: row.target, text: row.text }),
  ).toStrictEqual(row.needs);
});
