import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { StoredCommit } from '../state/types.ts';
import { renderVerification } from './render-git-commit.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

export function renderCommit(
  call: RepoCall,
  commit: StoredCommit,
): components['schemas']['commit'] {
  const repoURL = `${call.apiBase}/repos/${call.repo.fullName}`;
  const html = `${call.htmlBase}/${call.repo.fullName}/commit/`;
  const url = `${repoURL}/commits/${commit.sha}`;
  const user = commit.authorLogin === null ? null : renderUser(call, commit.authorLogin);

  return {
    url,
    sha: commit.sha,
    node_id: toNodeID('Commit', commit.sha),
    html_url: `${html}${commit.sha}`,
    comments_url: `${url}/comments`,
    commit: {
      url: `${repoURL}/git/commits/${commit.sha}`,
      author: { ...commit.author },
      committer: { ...commit.committer },
      message: commit.message,
      comment_count: 0,
      tree: { sha: commit.tree, url: `${repoURL}/git/trees/${commit.tree}` },
      verification: renderVerification(commit),
    },
    author: user,
    committer: user,
    parents: commit.parents.map((sha) => ({
      sha,
      url: `${repoURL}/commits/${sha}`,
      html_url: `${html}${sha}`,
    })),
  };
}
