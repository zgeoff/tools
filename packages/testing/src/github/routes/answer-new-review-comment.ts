import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { collectPullChanges } from '../pulls/collect-pull-changes.ts';
import { collectPullCommits } from '../pulls/collect-pull-commits.ts';
import { isCommentable } from '../pulls/is-commentable.ts';
import { createReviewComment } from '../records/reviews/create-review-comment.ts';
import { renderReviewComment } from '../render/render-review-comment.ts';
import { commentPlaceSchema } from './comment-place-schema.ts';
import { createCallerUser } from './create-caller-user.ts';
import { readRoutePull } from './read-route-pull.ts';
import { toCommentPlace } from './to-comment-place.ts';

const bodySchema = commentPlaceSchema.extend({
  commit_id: z.string(),
});

export function answerNewReviewComment(call: RepoCall): Response {
  const pull = readRoutePull(call);
  const body = parseBody(bodySchema, call.body);

  if (pull === undefined) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  if (!collectPullCommits(call.state, pull).has(body.data.commit_id)) {
    return answerError(422, 'Validation Failed: commit_id is not part of the pull request');
  }

  const place = toCommentPlace(body.data);
  const isWholeFile = body.data.subject_type === 'file';

  if (
    (place.line === null && !isWholeFile) ||
    !isCommentable(collectPullChanges(call.state, pull).files, place)
  ) {
    return answerError(422, 'Validation Failed: line could not be resolved');
  }

  const comment = createReviewComment(call.state, {
    repo: pull.repo,
    number: pull.number,
    path: place.path,
    line: place.line,
    side: place.side,
    startLine: place.startLine,
    commitSHA: body.data.commit_id,
    body: body.data.body,
    author: createCallerUser(call),
  });

  return answerJSON(renderReviewComment(call, comment), 201);
}
