import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { ReviewCommentRecord } from '../types.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

export function renderReviewComment(
  call: RepoCall,
  comment: ReviewCommentRecord,
): components['schemas']['pull-request-review-comment'] {
  const repoURL = `${call.apiBase}/repos/${comment.repo}`;
  const url = `${repoURL}/pulls/comments/${comment.id}`;
  const pullURL = `${repoURL}/pulls/${comment.number}`;
  const pullHTML = `${call.htmlBase}/${comment.repo}/pull/${comment.number}`;
  const html = `${pullHTML}#discussion_r${comment.id}`;

  return {
    url,
    pull_request_review_id: comment.reviewID,
    id: comment.id,
    node_id: toNodeID('PullRequestReviewComment', comment.id),
    diff_hunk: '',
    path: comment.path,
    commit_id: comment.commitSHA,
    original_commit_id: comment.commitSHA,
    ...(comment.inReplyTo !== null && { in_reply_to_id: comment.inReplyTo }),
    user: renderUser(call, comment.author),
    body: comment.body,
    created_at: comment.createdAt,
    updated_at: comment.updatedAt,
    html_url: html,
    pull_request_url: pullURL,
    author_association: 'CONTRIBUTOR',
    _links: {
      self: { href: url },
      html: { href: html },
      pull_request: { href: pullURL },
    },

    // GitHub leaves line null on an outdated comment, though its schema says a number.
    ...(comment.line !== null && { line: comment.line }),
    original_line: comment.originalLine,
    start_line: comment.startLine,
    original_start_line: comment.originalStartLine,
    start_side: comment.startLine === null ? null : comment.side,
    side: comment.side,
    reactions: buildNoReactions(url),
  };
}

function buildNoReactions(url: string) {
  return {
    url: `${url}/reactions`,
    total_count: 0,
    '+1': 0,
    '-1': 0,
    laugh: 0,
    confused: 0,
    heart: 0,
    hooray: 0,
    eyes: 0,
    rocket: 0,
  };
}
