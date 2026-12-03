import type { BranchWriteFacts } from './types.ts';

export type BranchWriteFailure = 'held' | 'rethrow';

// What a failed write of the sync branch means. A branch that moved to a commit the App did not
// write, under an open pull request, is a push by hand between the read and the write, and the repo
// is held. Any other failure is the run's own, so it fails the repo.
export function pickBranchWriteFailure(facts: Readonly<BranchWriteFacts>): BranchWriteFailure {
  const hasMoved = facts.currentHead !== null && facts.currentHead !== facts.expectedHead;

  return hasMoved && facts.pr !== null && !facts.isAppOnly ? 'held' : 'rethrow';
}
