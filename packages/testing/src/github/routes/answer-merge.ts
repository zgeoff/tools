import type { components } from '@octokit/openapi-types';
import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall } from '../http/types.ts';
import { pickMergeRefusal } from '../pulls/pick-merge-refusal.ts';
import { writeMerge } from '../pulls/write-merge.ts';
import { createCallerUser } from './create-caller-user.ts';
import { readRoutePull } from './read-route-pull.ts';

const bodySchema = z.object({
  commit_title: z.string().optional(),
  commit_message: z.string().optional(),
  sha: z.string().optional(),
  merge_method: z.enum(['merge', 'squash', 'rebase']).optional(),
});

export function answerMerge(call: RepoCall): Response {
  const pull = readRoutePull(call);
  const body = parseBody(bodySchema, call.body);

  if (pull === undefined) {
    return answerNotFound();
  }

  if (!body.isValid) {
    return body.refusal;
  }

  const sha = body.data.sha;
  const method = body.data.merge_method ?? 'merge';

  if (sha !== undefined && sha !== pull.headSHA && pull.state === 'open') {
    return answerError(409, 'Head branch was modified. Review and try the merge again.');
  }

  const refusal = pickMergeRefusal(call.state, pull, method);

  if (refusal !== null) {
    return answerError(405, refusal);
  }

  const answer: components['schemas']['pull-request-merge-result'] = {
    sha: writeMerge(call.state, pull, {
      method,
      title: body.data.commit_title,
      message: body.data.commit_message,
      login: createCallerUser(call),
    }),
    merged: true,
    message: 'Pull Request successfully merged',
  };

  return answerJSON(answer);
}
