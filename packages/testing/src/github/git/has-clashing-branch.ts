import type { FakeState } from '../state/types.ts';
import type { BranchKey } from '../types.ts';
import { isClashingBranchName } from './is-clashing-branch-name.ts';

export function hasClashingBranch(state: FakeState, branch: BranchKey): boolean {
  return [...state.branches.values()].some(
    (other) => other.repo === branch.repo && isClashingBranchName(branch.name, other.name),
  );
}
