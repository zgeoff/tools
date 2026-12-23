import { writePull } from '../pulls/write-pull.ts';
import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { BranchKey } from '../types.ts';

// Deleting a branch closes the open pull requests of it.
export function removeBranch(state: FakeState, branch: BranchKey): void {
  const open = [...state.pulls.values()].filter(
    (pull) => pull.state === 'open' && pull.headRepo === branch.repo && pull.head === branch.name,
  );

  for (const pull of open) {
    writePull(state, pull, { state: 'closed' });
  }

  state.branches.delete(buildKey(branch.repo, branch.name));
}
