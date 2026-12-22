import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import { buildKey } from '../state/build-key.ts';
import type { IssueCommentRecord } from '../types.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

export function renderIssueComment(
  call: RepoCall,
  comment: IssueCommentRecord,
): components['schemas']['issue-comment'] {
  const repoURL = `${call.apiBase}/repos/${comment.repo}`;
  const isPull = call.state.pulls.has(buildKey(comment.repo, comment.number));
  const kind = isPull ? 'pull' : 'issues';

  return {
    id: comment.id,
    node_id: toNodeID('IssueComment', comment.id),
    url: `${repoURL}/issues/comments/${comment.id}`,
    html_url: `${call.htmlBase}/${comment.repo}/${kind}/${comment.number}#issuecomment-${comment.id}`,
    issue_url: `${repoURL}/issues/${comment.number}`,
    body: comment.body,
    user: renderUser(call, comment.author),
    created_at: comment.createdAt,
    updated_at: comment.updatedAt,
    author_association: 'CONTRIBUTOR',
  };
}
