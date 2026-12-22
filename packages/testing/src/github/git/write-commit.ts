import type { FakeState, StoredCommit } from '../state/types.ts';
import type { GitIdentity } from '../types.ts';
import { buildCommitContent } from './build-commit-content.ts';
import { buildObjectSHA } from './build-object-sha.ts';
import { defaultIdentity } from './constants.ts';

export interface NewCommit {
  readonly tree: string;
  readonly parents: readonly string[];
  readonly message: string;
  readonly sha?: string | undefined;
  readonly author?: Partial<GitIdentity> | undefined;
  readonly committer?: Partial<GitIdentity> | undefined;
  readonly authorLogin?: string | null | undefined;
  readonly verified?: boolean | undefined;
}

// Adds a commit to the repo. It moves no branch.
export function writeCommit(state: FakeState, repo: string, commit: NewCommit): StoredCommit {
  const author = { ...defaultIdentity, ...commit.author };

  const content = {
    tree: commit.tree,
    parents: commit.parents,
    message: commit.message,
    author,
    committer: { ...author, ...commit.committer },
  };

  const stored: StoredCommit = {
    ...content,
    sha: commit.sha ?? buildObjectSHA('commit', buildCommitContent(content)),
    authorLogin: commit.authorLogin ?? null,
    verified: commit.verified ?? false,
  };

  const commits = state.commits.get(repo) ?? new Map<string, StoredCommit>();

  commits.set(stored.sha, stored);
  state.commits.set(repo, commits);

  return stored;
}
