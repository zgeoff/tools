import { expect, test } from 'bun:test';
import type { BranchWriteFailure } from './pick-branch-write-failure.ts';
import { pickBranchWriteFailure } from './pick-branch-write-failure.ts';
import type { BranchWriteFacts } from './types.ts';

test.each<[string, BranchWriteFacts, BranchWriteFailure]>([
  [
    'a branch that moved to a commit by hand under a pull request',
    { expectedHead: 'a', currentHead: 'b', pr: 4, isAppOnly: false },
    'held',
  ],
  [
    'a branch that moved with no pull request open',
    { expectedHead: 'a', currentHead: 'b', pr: null, isAppOnly: false },
    'rethrow',
  ],
  [
    'a branch that moved to a commit of the App',
    { expectedHead: 'a', currentHead: 'b', pr: 4, isAppOnly: true },
    'rethrow',
  ],
  [
    'a branch that did not move',
    { expectedHead: 'a', currentHead: 'a', pr: 4, isAppOnly: false },
    'rethrow',
  ],
  [
    'a branch that is gone',
    { expectedHead: 'a', currentHead: null, pr: 4, isAppOnly: true },
    'rethrow',
  ],
])('#pickBranchWriteFailure picks %s', (_title, facts, expected) => {
  expect(pickBranchWriteFailure(facts)).toBe(expected);
});
