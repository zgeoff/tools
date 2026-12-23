import type { FakeState, StoredCommit } from '../state/types.ts';
import { buildCommit } from './build-commit.ts';
import type { NewCommit } from './build-commit.ts';

// Adds a commit to the repo. It moves no branch.
export function writeCommit(state: FakeState, repo: string, commit: NewCommit): StoredCommit {
  const stored = buildCommit(commit);
  const commits = state.commits.get(repo) ?? new Map<string, StoredCommit>();

  commits.set(stored.sha, stored);
  state.commits.set(repo, commits);

  return stored;
}
