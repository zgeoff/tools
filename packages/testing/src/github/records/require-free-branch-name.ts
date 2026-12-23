import { hasClashingBranch } from '../git/has-clashing-branch.ts';
import type { FakeState } from '../state/types.ts';
import type { BranchKey } from '../types.ts';

// Throws for a new branch that git cannot hold beside those of the repo.
export function requireFreeBranchName(state: FakeState, branch: BranchKey): void {
  if (hasClashingBranch(state, branch)) {
    throw new Error(`${branch.repo} has a branch that the name ${branch.name} clashes with`);
  }
}
