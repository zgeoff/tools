import { expect, test } from 'bun:test';
import { collectWorkflowPaths } from './collect-workflow-paths.ts';

test('it lists the workflow files of the tree and no symlink or nested file', () => {
  const files = new Map([
    ['.github/workflows/pr.yml', { sha: 'a', mode: '100644' }],
    ['.github/workflows/release.yaml', { sha: 'b', mode: '100644' }],
    ['.github/workflows/linked.yml', { sha: 'c', mode: '120000' }],
    ['.github/workflows/lib/helper.yml', { sha: 'd', mode: '100644' }],
    ['.github/PULL_REQUEST_TEMPLATE.md', { sha: 'e', mode: '100644' }],
  ]);

  expect(collectWorkflowPaths(files)).toStrictEqual([
    '.github/workflows/pr.yml',
    '.github/workflows/release.yaml',
  ]);
});
