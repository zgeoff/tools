import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { StoredCommit } from '../state/types.ts';
import { toNodeID } from './to-node-id.ts';

export function renderGitCommit(
  call: RepoCall,
  commit: StoredCommit,
): components['schemas']['git-commit'] {
  const repoURL = `${call.apiBase}/repos/${call.repo.fullName}`;

  return {
    sha: commit.sha,
    node_id: toNodeID('Commit', commit.sha),
    url: `${repoURL}/git/commits/${commit.sha}`,
    html_url: `${call.htmlBase}/${call.repo.fullName}/commit/${commit.sha}`,
    author: { ...commit.author },
    committer: { ...commit.committer },
    message: commit.message,
    tree: { sha: commit.tree, url: `${repoURL}/git/trees/${commit.tree}` },
    parents: commit.parents.map((sha) => ({
      sha,
      url: `${repoURL}/git/commits/${sha}`,
      html_url: `${call.htmlBase}/${call.repo.fullName}/commit/${sha}`,
    })),
    verification: renderVerification(commit),
  };
}

export function renderVerification(commit: StoredCommit) {
  return {
    verified: commit.verified,
    reason: commit.verified ? 'valid' : 'unsigned',
    signature: null,
    payload: null,
    verified_at: commit.verified ? commit.committer.date : null,
  };
}
