import { expect, test } from 'bun:test';
import { pickRepoPlan } from './pick-repo-plan.ts';
import type { PullRequestState, RepoChanges, RepoFacts, RepoPlan } from './types.ts';

// A repo with a branch of the App's own commits that holds the desired files and an open pull
// request, which each case then bends.
function setupTest() {
  const syncSha = 'a'.repeat(40);

  const pullRequest: PullRequestState = {
    number: 4,
    id: 'PR_4',
    title: 'chore(sync): update tea',
    body: '',
    hasAutoMerge: false,
  };

  const change = {
    name: 'tea',
    description: 'The tea file',
    subject: 'chore: sync tea',
    files: [
      {
        kind: 'write',
        path: 'tea.txt',
        mode: '100644',
        content: new TextEncoder().encode('tea\n'),
      },
    ],
  } as const;

  const changes: RepoChanges = {
    changes: [change],
    listed: [{ name: 'tea', description: 'The tea file' }],
  };

  // The tree that main plus the change makes, with the ID that git gives the text 'tea\n'.
  const desired = new Map([
    ['kept.txt', { sha: 'k', mode: '100644' }],
    ['tea.txt', { sha: 'a01ebc374d00a6e64f55100ae31cf6aef8858f10', mode: '100644' }],
  ]);

  const facts: RepoFacts = {
    state: {
      id: 'R_1',
      base: 'main',
      baseHead: 'b',
      baseTree: 'bt',
      files: new Map([['kept.txt', { sha: 'k', mode: '100644' }]]),
      branchHead: 'h',
      pullRequest,
    },
    syncSha,
    hasNewerPinOnMain: false,
    isAppOnly: true,
    branchFiles: desired,
    hasNewerPinOnBranch: false,
    marker: 'repo-sync delivers this file from zgeoff/tools',
    deliveredPaths: ['kept.txt', 'tea.txt'],
    branchOnlyWorkflows: new Map(),
    changes,
  };

  const text = {
    title: 'chore(sync): update the tea',
    body: expect.stringContaining(syncSha),
  };

  return { facts, pullRequest, change, text };
}

type Ctx = ReturnType<typeof setupTest>;

test.each<[string, (ctx: Ctx) => RepoFacts, (ctx: Ctx) => RepoPlan]>([
  [
    'a main that pins a newer commit',
    (ctx) => ({ ...ctx.facts, hasNewerPinOnMain: true }),
    () => ({ kind: 'current' }),
  ],
  [
    'no change and no pull request',
    (ctx) => ({
      ...ctx.facts,
      changes: { changes: [], listed: [] },
      state: { ...ctx.facts.state, pullRequest: null },
    }),
    () => ({ kind: 'current' }),
  ],
  [
    'no change and an open pull request',
    (ctx) => ({ ...ctx.facts, changes: { changes: [], listed: [] } }),
    () => ({ kind: 'close', pr: 4, branchHead: 'h' }),
  ],
  [
    'a hand commit on the branch of an open pull request',
    (ctx) => ({ ...ctx.facts, isAppOnly: false }),
    () => ({ kind: 'held', pr: 4 }),
  ],
  [
    'a hand commit and no change on main',
    (ctx) => ({ ...ctx.facts, isAppOnly: false, changes: { changes: [], listed: [] } }),
    () => ({ kind: 'held', pr: 4 }),
  ],
  [
    'a hand commit on the branch with no pull request',
    (ctx) => ({ ...ctx.facts, isAppOnly: false, state: { ...ctx.facts.state, pullRequest: null } }),
    () => ({
      kind: 'fail',
      reason: 'the sync branch holds a commit the App did not write, and no pull request is open',
    }),
  ],
  [
    'a branch that pins a newer commit and differs from main only where the sync reaches',
    (ctx) => ({ ...ctx.facts, hasNewerPinOnBranch: true }),
    () => ({ kind: 'waiting', pr: 4 }),
  ],
  [
    'a branch that pins a newer commit and moves a pin in a workflow that main holds',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      state: {
        ...ctx.facts.state,
        files: new Map([
          ...ctx.facts.state.files,
          ['.github/workflows/guard.yml', { sha: 'g1', mode: '100644' }],
        ]),
      },
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/guard.yml', { sha: 'g2', mode: '100644' }],
      ]),
    }),
    () => ({ kind: 'waiting', pr: 4 }),
  ],
  [
    'a branch that pins a newer commit and adds a workflow without the marker',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/new.yml', { sha: 'n', mode: '100644' }],
      ]),
      branchOnlyWorkflows: new Map([['.github/workflows/new.yml', 'name: New\njobs: {}\n']]),
    }),
    () => ({
      kind: 'fail',
      reason:
        'the sync pull request pins a newer commit but also changes files that no sync delivers: .github/workflows/new.yml',
    }),
  ],
  [
    'a branch that pins a newer commit and adds the old repo-sync stub without the marker',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/repo-sync.yml', { sha: 's', mode: '100644' }],
      ]),
      branchOnlyWorkflows: new Map([['.github/workflows/repo-sync.yml', 'name: Sync\njobs: {}\n']]),
    }),
    () => ({
      kind: 'fail',
      reason:
        'the sync pull request pins a newer commit but also changes files that no sync delivers: .github/workflows/repo-sync.yml',
    }),
  ],
  [
    'a branch that pins a newer commit and adds a workflow that has the marker on a later line',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/new.yml', { sha: 'n', mode: '100644' }],
      ]),
      branchOnlyWorkflows: new Map([
        [
          '.github/workflows/new.yml',
          'name: New\n# repo-sync delivers this file from zgeoff/tools\njobs: {}\n',
        ],
      ]),
    }),
    () => ({
      kind: 'fail',
      reason:
        'the sync pull request pins a newer commit but also changes files that no sync delivers: .github/workflows/new.yml',
    }),
  ],
  [
    'a branch that pins a newer commit and adds a workflow that opens with the marker',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/new.yml', { sha: 'n', mode: '100644' }],
      ]),
      branchOnlyWorkflows: new Map([
        [
          '.github/workflows/new.yml',
          '# repo-sync delivers this file from zgeoff/tools\nname: New\njobs: {}\n',
        ],
      ]),
    }),
    () => ({ kind: 'waiting', pr: 4 }),
  ],
  [
    'a branch that pins a newer commit and adds a workflow without the marker that the manifest lists',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      deliveredPaths: [...ctx.facts.deliveredPaths, '.github/workflows/pr.yml'],
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/pr.yml', { sha: 'p', mode: '100644' }],
      ]),
      branchOnlyWorkflows: new Map([['.github/workflows/pr.yml', 'name: PR\njobs: {}\n']]),
    }),
    () => ({
      kind: 'fail',
      reason:
        'the sync pull request pins a newer commit but also changes files that no sync delivers: .github/workflows/pr.yml',
    }),
  ],
  [
    'a branch that pins a newer commit and adds a workflow with the marker that the manifest lists',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      deliveredPaths: [...ctx.facts.deliveredPaths, '.github/workflows/pr.yml'],
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['.github/workflows/pr.yml', { sha: 'p', mode: '100644' }],
      ]),
      branchOnlyWorkflows: new Map([
        [
          '.github/workflows/pr.yml',
          '# repo-sync delivers this file from zgeoff/tools\nname: PR\njobs: {}\n',
        ],
      ]),
    }),
    () => ({ kind: 'waiting', pr: 4 }),
  ],
  [
    'a branch that pins a newer commit and updates a delivered file that main already holds',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      changes: { changes: [], listed: [] },
      branchFiles: new Map([...ctx.facts.state.files, ['kept.txt', { sha: 'k2', mode: '100644' }]]),
    }),
    () => ({ kind: 'waiting', pr: 4 }),
  ],
  [
    'a branch that pins a newer commit and holds an extra file',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['extra.txt', { sha: 'e', mode: '100644' }],
      ]),
    }),
    () => ({
      kind: 'fail',
      reason:
        'the sync pull request pins a newer commit but also changes files that no sync delivers: extra.txt',
    }),
  ],
  [
    'a branch that pins a newer commit while main holds every file',
    (ctx) => ({
      ...ctx.facts,
      hasNewerPinOnBranch: true,
      changes: { changes: [], listed: [] },
      branchFiles: new Map([...ctx.facts.state.files, ['tea.txt', { sha: 't', mode: '100644' }]]),
    }),
    () => ({ kind: 'waiting', pr: 4 }),
  ],
  [
    'a branch that pins a newer commit before the run has read changes',
    (ctx) => ({ ...ctx.facts, hasNewerPinOnBranch: true, changes: null }),
    () => ({ kind: 'read-changes' }),
  ],
  [
    'a pull request that the run has not yet read changes for',
    (ctx) => ({ ...ctx.facts, changes: null }),
    () => ({ kind: 'read-changes' }),
  ],
  [
    'a branch that holds the desired files',
    (ctx) => ctx.facts,
    (ctx) => ({
      kind: 'pending',
      pullRequest: ctx.pullRequest,
      branchHead: 'h',
      text: ctx.text,
      shouldEnableAutoMerge: true,
    }),
  ],
  [
    'a branch that holds the desired files with auto-merge on',
    (ctx) => ({
      ...ctx.facts,
      state: { ...ctx.facts.state, pullRequest: { ...ctx.pullRequest, hasAutoMerge: true } },
    }),
    (ctx) => ({
      kind: 'pending',
      pullRequest: { ...ctx.pullRequest, hasAutoMerge: true },
      branchHead: 'h',
      text: ctx.text,
      shouldEnableAutoMerge: false,
    }),
  ],
  [
    'a branch that lacks the desired files',
    (ctx) => ({ ...ctx.facts, branchFiles: new Map() }),
    (ctx) => ({
      kind: 'write',
      pullRequest: ctx.pullRequest,
      changes: [ctx.change],
      text: ctx.text,
      shouldDisableAutoMerge: false,
    }),
  ],
  [
    'a branch with an extra file beyond the desired files',
    (ctx) => ({
      ...ctx.facts,
      branchFiles: new Map([
        ...(ctx.facts.branchFiles ?? []),
        ['extra.txt', { sha: 'e', mode: '100644' }],
      ]),
    }),
    (ctx) => ({
      kind: 'write',
      pullRequest: ctx.pullRequest,
      changes: [ctx.change],
      text: ctx.text,
      shouldDisableAutoMerge: false,
    }),
  ],
  [
    'a pull request with auto-merge on and a branch that lacks the desired files',
    (ctx) => ({
      ...ctx.facts,
      branchFiles: new Map(),
      state: { ...ctx.facts.state, pullRequest: { ...ctx.pullRequest, hasAutoMerge: true } },
    }),
    (ctx) => ({
      kind: 'write',
      pullRequest: { ...ctx.pullRequest, hasAutoMerge: true },
      changes: [ctx.change],
      text: ctx.text,
      shouldDisableAutoMerge: true,
    }),
  ],
  [
    'no branch and a change',
    (ctx) => ({
      ...ctx.facts,
      branchFiles: null,
      state: { ...ctx.facts.state, branchHead: null, pullRequest: null },
    }),
    (ctx) => ({
      kind: 'write',
      pullRequest: null,
      changes: [ctx.change],
      text: ctx.text,
      shouldDisableAutoMerge: false,
    }),
  ],
  [
    'a branch of the App with no pull request',
    (ctx) => ({ ...ctx.facts, state: { ...ctx.facts.state, pullRequest: null } }),
    (ctx) => ({
      kind: 'write',
      pullRequest: null,
      changes: [ctx.change],
      text: ctx.text,
      shouldDisableAutoMerge: false,
    }),
  ],
])('#pickRepoPlan picks the plan for %s', (_title, bend, expected) => {
  const ctx = setupTest();

  expect(pickRepoPlan(bend(ctx))).toStrictEqual(expected(ctx));
});
