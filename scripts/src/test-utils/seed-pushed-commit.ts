import type { BranchKey, CommitSeed, FakeGitHub } from '@zgeoff/testing/github';
import invariant from 'tiny-invariant';

export type PushedCommit = Omit<CommitSeed, 'repo' | 'sha' | 'parents'>;

// Adds a commit on top of a branch and moves the branch to it, as a push does. Returns the new head.
export function seedPushedCommit(
  github: FakeGitHub,
  branch: BranchKey,
  commit: PushedCommit,
): string {
  const current = github.branches.read(branch);

  invariant(current, `${branch.repo} has no branch ${branch.name} to push to`);

  const pushed = github.commits.seed({ ...commit, repo: branch.repo, parents: [current.sha] });

  github.branches.update(branch, { sha: pushed.sha });

  return pushed.sha;
}
