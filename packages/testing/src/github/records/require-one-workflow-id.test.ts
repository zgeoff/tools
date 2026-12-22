import { expect, test } from 'bun:test';
import { requireOneWorkflowID } from './require-one-workflow-id.ts';
import type { WorkflowRunIdentity } from './require-one-workflow-id.ts';

test.each<[string, WorkflowRunIdentity]>([
  [
    'a known file with another ID',
    { id: 2, repo: 'acme/kiln', workflow: 'one.yml', workflowID: 2 },
  ],
  ['the ID of another file', { id: 2, repo: 'acme/kiln', workflow: 'two.yml', workflowID: 1 }],
  ['the ID of another repo', { id: 2, repo: 'acme/glaze', workflow: 'one.yml', workflowID: 1 }],
])('it refuses %s', (_title, run) => {
  const known = {
    id: 1,
    repo: 'acme/kiln',
    workflow: 'one.yml',
    workflowID: 1,
    name: 'one.yml',
    event: 'push',
    runAttempt: 1,
    runNumber: 1,
    branch: 'main',
    sha: '0'.repeat(40),
    status: 'queued',
    conclusion: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as const;

  expect(() => {
    requireOneWorkflowID([known], run);
  }).toThrow();
});
