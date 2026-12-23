import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { markdownSchema } from '../http/markdown-schema.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { writePull } from '../pulls/write-pull.ts';
import { renderPull } from '../render/render-pull.ts';
import { buildKey } from '../state/build-key.ts';
import { readRoutePull } from './read-route-pull.ts';

const editSchema = z.object({
  title: z.string().optional(),
  body: markdownSchema.nullable().optional(),
  state: z.enum(['open', 'closed']).optional(),
  base: z.string().optional(),
  maintainer_can_modify: z.boolean().optional(),
});

export function answerEditedPull(call: RepoCall): Response {
  const current = readRoutePull(call);
  const body = parseBody(editSchema, call.body);

  if (current === undefined) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const title = body.data.title;
  const text = body.data.body;
  const state = body.data.state;
  const base = body.data.base;
  const canModify = body.data.maintainer_can_modify;

  if (state === 'open' && current.merged) {
    return answerError(422, 'Cannot reopen a merged pull request.');
  }

  if (base !== undefined && !call.state.branches.has(buildKey(call.repo.fullName, base))) {
    return answerError(422, 'Validation Failed: base');
  }

  const stored = call.state.pulls.get(buildKey(current.repo, current.number));

  if (stored === undefined) {
    return answerNotFound();
  }

  const pull = writePull(call.state, stored, {
    ...(title !== undefined && { title }),
    ...(text !== undefined && { body: text }),
    ...(state !== undefined && { state }),
    ...(base !== undefined && { base }),
    ...(canModify !== undefined && { maintainerCanModify: canModify }),
  });

  return answerJSON(renderPull(call, pull));
}
