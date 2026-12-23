import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';

// Throws unless the repo has an issue or a pull request of the number.
export function requireNumbered(state: FakeState, repo: string, number: number): void {
  const key = buildKey(repo, number);

  if (!state.issues.has(key) && !state.pulls.has(key)) {
    throw new Error(`${repo} has no issue or pull request ${number}`);
  }
}
