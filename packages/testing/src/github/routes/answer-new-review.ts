import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { collectPullChanges } from '../pulls/collect-pull-changes.ts';
import { collectPullCommits } from '../pulls/collect-pull-commits.ts';
import { isCommentable } from '../pulls/is-commentable.ts';
import { createReviewComment } from '../records/reviews/create-review-comment.ts';
import { createReview } from '../records/reviews/create-review.ts';
import { renderReview } from '../render/render-review.ts';
import { commentPlaceSchema } from './comment-place-schema.ts';
import { createCallerUser } from './create-caller-user.ts';
import { readRoutePull } from './read-route-pull.ts';
import { toCommentPlace } from './to-comment-place.ts';

const bodySchema = z.object({
  commit_id: z.string().optional(),
  body: markdownSchema.optional(),
  event: z.enum(['APPROVE', 'REQUEST_CHANGES', 'COMMENT']).optional(),
  comments: z.array(commentPlaceSchema).optional(),
});

export function answerNewReview(call: RepoCall): Response {
  const pull = readRoutePull(call);
  const body = parseBody(bodySchema, call.body);

  if (pull === undefined) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const commitSHA = body.data.commit_id ?? pull.headSHA;

  if (!collectPullCommits(call.state, pull).has(commitSHA)) {
    return answerError(422, 'Validation Failed: commit_id is not part of the pull request');
  }

  const event = body.data.event ?? 'PENDING';
  const text = body.data.body ?? '';

  const comments = (body.data.comments ?? []).map((comment) => ({
    place: toCommentPlace(comment),
    body: comment.body,
  }));

  const author = createCallerUser(call);

  if (author === pull.user && (event === 'APPROVE' || event === 'REQUEST_CHANGES')) {
    return answerError(422, 'Can not review your own pull request');
  }

  if (
    (event === 'REQUEST_CHANGES' || event === 'COMMENT') &&
    text === '' &&
    comments.length === 0
  ) {
    return answerError(422, 'Validation Failed: body');
  }

  const files = collectPullChanges(call.state, pull).files;

  // One comment outside the diff refuses the whole review.
  if (
    comments.some((comment) => comment.place.line === null || !isCommentable(files, comment.place))
  ) {
    return answerError(422, 'Validation Failed: line could not be resolved');
  }

  const review = createReview(call.state, {
    repo: pull.repo,
    number: pull.number,
    author,
    body: text,
    event,
    commitSHA,
  });

  for (const comment of comments) {
    createReviewComment(call.state, {
      repo: pull.repo,
      number: pull.number,
      path: comment.place.path,
      line: comment.place.line,
      side: comment.place.side,
      startLine: comment.place.startLine,
      commitSHA: review.commitSHA,
      reviewID: review.id,
      body: comment.body,
      author,
    });
  }

  return answerJSON(renderReview(call, review));
}
