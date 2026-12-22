import type { StoredCommit } from '../state/types.ts';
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

// The commit as a repo stores it, with git's sha when none is given.
export function buildCommit(commit: NewCommit): StoredCommit {
  const author = { ...defaultIdentity, ...commit.author };

  const content = {
    tree: commit.tree,
    parents: commit.parents,
    message: commit.message,
    author,
    committer: { ...author, ...commit.committer },
  };

  return {
    ...content,
    sha: commit.sha ?? buildObjectSHA('commit', buildCommitContent(content)),
    authorLogin: commit.authorLogin ?? null,
    verified: commit.verified ?? false,
  };
}
