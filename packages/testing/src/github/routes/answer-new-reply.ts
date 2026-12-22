import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { createReviewComment } from '../records/reviews/create-review-comment.ts';
import { renderReviewComment } from '../render/render-review-comment.ts';
import { createCallerUser } from './create-caller-user.ts';
import { readRoutePull } from './read-route-pull.ts';

const bodySchema = z.object({ body: z.string() });

export function answerNewReply(call: RepoCall): Response {
  const pull = readRoutePull(call);
  const parent = call.state.reviewComments.get(Number(call.params['id']));
  const body = parseBody(bodySchema, call.body);

  if (pull === undefined || parent?.repo !== pull.repo || parent.number !== pull.number) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  if (parent.inReplyTo !== null) {
    return answerError(422, 'Validation Failed: a reply cannot be replied to');
  }

  const comment = createReviewComment(call.state, {
    repo: pull.repo,
    number: pull.number,
    inReplyTo: parent.id,
    body: body.data.body,
    author: createCallerUser(call),
  });

  return answerJSON(renderReviewComment(call, comment), 201);
}
