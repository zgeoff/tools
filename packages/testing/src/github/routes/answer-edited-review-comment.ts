import { z } from 'zod';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { renderReviewComment } from '../render/render-review-comment.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';

const bodySchema = z.object({ body: markdownSchema });

export function answerEditedReviewComment(call: RepoCall): Response {
  const comment = call.state.reviewComments.get(Number(call.params['id']));
  const body = parseBody(bodySchema, call.body);

  if (comment === undefined || comment.repo !== call.repo.fullName) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const next = {
    ...comment,
    body: body.data.body,
    updatedAt: formatTimestamp(call.state.settings.now()),
  };

  call.state.reviewComments.set(comment.id, next);

  return answerJSON(renderReviewComment(call, next));
}
