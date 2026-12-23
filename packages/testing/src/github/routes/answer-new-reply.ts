import { z } from 'zod';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { createReviewComment } from '../records/reviews/create-review-comment.ts';
import { renderReviewComment } from '../render/render-review-comment.ts';
import { createCallerUser } from './create-caller-user.ts';
import { readRoutePull } from './read-route-pull.ts';

const bodySchema = z.object({ body: markdownSchema });

export function answerNewReply(call: RepoCall): Response {
  const pull = readRoutePull(call);
  const parent = call.state.reviewComments.get(Number(call.params['id']));
  const body = parseBody(bodySchema, call.body);

  // GitHub takes the id of a top-level comment alone, so a reply's id names none.
  if (
    pull === undefined ||
    parent?.repo !== pull.repo ||
    parent.number !== pull.number ||
    parent.inReplyTo !== null
  ) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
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
