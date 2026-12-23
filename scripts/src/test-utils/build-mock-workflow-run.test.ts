import { expect, test } from 'bun:test';
import { buildMockWorkflowRun } from './build-mock-workflow-run.ts';

test('it builds a passed push run of main, with the fields it is given', () => {
  expect(buildMockWorkflowRun({ id: 7, conclusion: 'failure' })).toStrictEqual({
    id: 7,
    created_at: '2026-01-01T00:00:00Z',
    name: 'Main',
    event: 'push',
    head_branch: 'main',
    conclusion: 'failure',
    head_sha: 'a'.repeat(40),
    head_repository: { full_name: 'example/tools' },
  });
});
