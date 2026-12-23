import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { ReviewEvent, ReviewRecord } from '../types.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

const states = {
  APPROVE: 'APPROVED',
  REQUEST_CHANGES: 'CHANGES_REQUESTED',
  COMMENT: 'COMMENTED',
  PENDING: 'PENDING',
} as const satisfies Record<ReviewEvent, string>;

export function renderReview(
  call: RepoCall,
  review: ReviewRecord,
): components['schemas']['pull-request-review'] {
  const pullURL = `${call.apiBase}/repos/${review.repo}/pulls/${review.number}`;
  const pullHTML = `${call.htmlBase}/${review.repo}/pull/${review.number}`;
  const html = `${pullHTML}#pullrequestreview-${review.id}`;

  return {
    id: review.id,
    node_id: toNodeID('PullRequestReview', review.id),
    user: renderUser(call, review.author),
    body: review.body,
    state: states[review.event],
    html_url: html,
    pull_request_url: pullURL,
    commit_id: review.commitSHA,
    ...(review.event !== 'PENDING' && { submitted_at: review.submittedAt }),
    author_association: 'CONTRIBUTOR',
    _links: { html: { href: html }, pull_request: { href: pullURL } },
  };
}
