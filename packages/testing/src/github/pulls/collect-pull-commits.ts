import type { FakeState, StoredCommit, StoredPull } from '../state/types.ts';

// The commits of both sides: a fork's head commits are not in the base repo.
export function collectPullCommits(
  state: FakeState,
  pull: Pick<StoredPull, 'repo' | 'headRepo'>,
): ReadonlyMap<string, StoredCommit> {
  const base = state.commits.get(pull.repo) ?? new Map<string, StoredCommit>();

  return pull.headRepo === pull.repo
    ? base
    : new Map([...base, ...(state.commits.get(pull.headRepo) ?? [])]);
}
