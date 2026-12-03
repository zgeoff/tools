import { expect, test } from 'bun:test';
import { pickRepoMove } from './pick-repo-move.ts';

function setupTest() {
  return { pickRepoMove };
}

test.each([
  [
    'a job calls checks.yml from zgeoff/tools at a commit',
    'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1',
    'acme/widgets',
    'shared',
  ],
  [
    'a job calls checks.yml from zgeoff/tools at a tag',
    'zgeoff/tools/.github/workflows/checks.yml@v3',
    'acme/widgets',
    'shared',
  ],
  [
    'a job calls checks.yml from zgeoff/tools with no ref',
    'zgeoff/tools/.github/workflows/checks.yml',
    undefined,
    'shared',
  ],
  [
    'zgeoff/tools calls its own checks.yml by local path',
    './.github/workflows/checks.yml',
    'zgeoff/tools',
    'tools',
  ],
  [
    'another repo calls its own checks.yml by local path',
    './.github/workflows/checks.yml',
    'acme/widgets',
    'none',
  ],
  [
    'a repo with no known origin calls its own checks.yml by local path',
    './.github/workflows/checks.yml',
    undefined,
    'none',
  ],
  [
    'a job calls bun-checks.yml',
    'zgeoff/tools/.github/workflows/bun-checks.yml@3f2a9c1',
    'acme/widgets',
    'none',
  ],
  [
    'a job calls a checks.yml of another repo',
    'acme/ci/.github/workflows/checks.yml@3f2a9c1',
    'acme/widgets',
    'none',
  ],
  ['a job calls another local workflow', './.github/workflows/lint.yml', 'zgeoff/tools', 'none'],
] as const)('#pickRepoMove reads a repo where %s as %s', (_title, uses, repoSlug, expected) => {
  const ctx = setupTest();

  expect(ctx.pickRepoMove([{ jobs: { checks: { uses } } }], repoSlug)).toBe(expected);
});

test('#pickRepoMove finds the call in any workflow', () => {
  const ctx = setupTest();

  const workflows = [
    { jobs: { lint: { 'runs-on': 'ubuntu-latest' } } },
    'not a workflow',
    { jobs: { checks: { uses: 'zgeoff/tools/.github/workflows/checks.yml@3f2a9c1' } } },
  ];

  expect(ctx.pickRepoMove(workflows, 'acme/widgets')).toBe('shared');
});

test('#pickRepoMove reads a repo with no workflow as unmoved', () => {
  const ctx = setupTest();

  expect(ctx.pickRepoMove([], 'zgeoff/tools')).toBe('none');
});
