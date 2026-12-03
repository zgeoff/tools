import { expect, test } from 'bun:test';
import { pickCheckedPaths } from './pick-checked-paths.ts';
import type { MovedRepo, RepoState } from './types.ts';

function setupTest() {
  const hook = { path: 'lefthook.yml', lines: [], document: undefined };

  const repo: MovedRepo = {
    move: 'shared',
    plan: { kind: 'invalid', errors: [] },
    packageScripts: undefined,
    planLines: [],
  };

  const moved: RepoState = { move: 'shared', repo, hooks: [hook] };
  const unmoved: RepoState = { move: 'none', repo: undefined, hooks: [] };

  const workflowPaths = [
    '.github/workflows/main.yml',
    '.github/workflows/pr.yml',
    'sync/src/workflow-callers/guard.yml',
  ];

  return { pickCheckedPaths, hook, moved, unmoved, workflowPaths };
}

test('#pickCheckedPaths picks every workflow and hook when no path is asked', () => {
  const ctx = setupTest();

  expect(ctx.pickCheckedPaths([], ctx.workflowPaths, ctx.moved)).toStrictEqual({
    workflows: ctx.workflowPaths,
    hooks: [ctx.hook],
  });
});

test.each([
  ['.github/ci.yml'],
  ['package.json'],
  ['lefthook.yml'],
  ['lefthook.yaml'],
  ['.github/workflows/pr.yml'],
])('#pickCheckedPaths picks every workflow and hook of a moved repo when %s is asked', (path) => {
  const ctx = setupTest();

  expect(ctx.pickCheckedPaths([path], ctx.workflowPaths, ctx.moved)).toStrictEqual({
    workflows: ctx.workflowPaths,
    hooks: [ctx.hook],
  });
});

test('#pickCheckedPaths picks only the asked workflow of a moved repo for a path that is no input', () => {
  const ctx = setupTest();

  expect(
    ctx.pickCheckedPaths(['sync/src/workflow-callers/guard.yml'], ctx.workflowPaths, ctx.moved),
  ).toStrictEqual({ workflows: ['sync/src/workflow-callers/guard.yml'], hooks: [] });
});

test('#pickCheckedPaths picks only the asked workflows of a repo that has not moved', () => {
  const ctx = setupTest();

  expect(
    ctx.pickCheckedPaths(
      ['.github/workflows/pr.yml', '.github/ci.yml'],
      ctx.workflowPaths,
      ctx.unmoved,
    ),
  ).toStrictEqual({ workflows: ['.github/workflows/pr.yml'], hooks: [] });
});
