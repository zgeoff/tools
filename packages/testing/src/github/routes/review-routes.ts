import { answerNotFound } from '../http/answer-not-found.ts';
import { answerPage } from '../http/answer-page.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { renderReviewComment } from '../render/render-review-comment.ts';
import { collectOldestFirst } from '../state/collect-oldest-first.ts';
import { answerEditedReviewComment } from './answer-edited-review-comment.ts';
import { answerNewReply } from './answer-new-reply.ts';
import { answerNewReviewComment } from './answer-new-review-comment.ts';
import { answerNewReview } from './answer-new-review.ts';
import { readRoutePull } from './read-route-pull.ts';

const pullsRead = { name: 'pull_requests', level: 'read' } as const;
const pullsWrite = { name: 'pull_requests', level: 'write' } as const;

export const reviewRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/pulls/{number}/comments',
    auth: pullsRead,
    answer: answerReviewComments,
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/pulls/{number}/comments',
    auth: pullsWrite,
    answer: answerNewReviewComment,
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/pulls/{number}/comments/{id}/replies',
    auth: pullsWrite,
    answer: answerNewReply,
  },
  {
    method: 'PATCH',
    path: '/repos/{owner}/{repo}/pulls/comments/{id}',
    auth: pullsWrite,
    answer: answerEditedReviewComment,
  },
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/pulls/{number}/reviews',
    auth: pullsWrite,
    answer: answerNewReview,
  },
];

function answerReviewComments(call: RepoCall): Response {
  const pull = readRoutePull(call);
  const since = Date.parse(call.url.searchParams.get('since') ?? '1970-01-01T00:00:00Z');

  if (pull === undefined) {
    return answerNotFound();
  }

  const comments = [...call.state.reviewComments.values()].filter(
    (comment) =>
      comment.repo === pull.repo &&
      comment.number === pull.number &&
      Date.parse(comment.updatedAt) >= since,
  );

  // With no sort the comments are in the order of their ids, and GitHub ignores direction.
  const sort = call.url.searchParams.get('sort');

  const ascending =
    sort === null
      ? comments.toSorted((left, right) => left.id - right.id)
      : collectOldestFirst(comments, (comment) =>
          sort === 'updated' ? comment.updatedAt : comment.createdAt,
        );

  const isDescending = sort !== null && call.url.searchParams.get('direction') === 'desc';
  const sorted = isDescending ? ascending.toReversed() : ascending;

  return answerPage(call, sorted, (comment) => renderReviewComment(call, comment));
}
