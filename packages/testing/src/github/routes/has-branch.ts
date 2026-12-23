import type { FakeState } from '../state/types.ts';

// GitHub calls a repo with no branch empty, whatever commits it holds.
export function hasBranch(state: FakeState, repo: string): boolean {
  return [...state.branches.values()].some((branch) => branch.repo === repo);
}
