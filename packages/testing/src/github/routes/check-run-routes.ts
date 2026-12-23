import { z } from 'zod';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { parseBody } from '../http/parse-body.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { createCheckRun } from '../records/create-check-records.ts';
import { renderCheckRun } from '../render/render-check-run.ts';

const bodySchema = z.object({
  name: z.string(),
  head_sha: z.string(),
  status: z.enum(['queued', 'in_progress', 'completed']).optional(),
  conclusion: z
    .enum(['success', 'failure', 'neutral', 'cancelled', 'skipped', 'timed_out', 'action_required'])
    .optional(),
  details_url: z.string().optional(),
  external_id: z.string().optional(),
  started_at: z.iso.datetime({ offset: true }).optional(),
  completed_at: z.iso.datetime({ offset: true }).optional(),
  output: z
    .object({ title: z.string(), summary: z.string(), text: z.string().optional() })
    .optional(),
});

export const checkRunRoutes: readonly Route[] = [
  {
    method: 'POST',
    path: '/repos/{owner}/{repo}/check-runs',
    auth: { name: 'checks', level: 'write' },
    answer: answerNewCheckRun,
  },
];

function answerNewCheckRun(call: RepoCall): Response {
  // GitHub lets only an app create a check run.
  if (call.caller.kind !== 'installation') {
    return answerError(403, 'You must authenticate via a GitHub App.');
  }

  const body = parseBody(bodySchema, call.body);

  if (!body.isValid) {
    return body.refusal;
  }

  const data = body.data;

  if (call.state.commits.get(call.repo.fullName)?.has(data.head_sha) !== true) {
    return answerError(422, `No commit found for SHA: ${data.head_sha}`);
  }

  const isDone = data.status === 'completed' || data.completed_at !== undefined;

  if (isDone && data.conclusion === undefined) {
    return answerError(422, 'Invalid request: conclusion');
  }

  const run = createCheckRun(call.state, {
    repo: call.repo.fullName,
    sha: data.head_sha,
    name: data.name,
    appID: call.caller.installation.appID,
    ...(data.status !== undefined && { status: data.status }),
    ...(data.conclusion !== undefined && { conclusion: data.conclusion, status: 'completed' }),
    ...(data.details_url !== undefined && { detailsURL: data.details_url }),
    ...(data.external_id !== undefined && { externalID: data.external_id }),
    ...(data.started_at !== undefined && { startedAt: data.started_at }),
    ...(data.completed_at !== undefined && { completedAt: data.completed_at }),
    ...(data.output !== undefined && {
      title: data.output.title,
      summary: data.output.summary,
      text: data.output.text ?? null,
    }),
  });

  return answerJSON(renderCheckRun(call, run), 201);
}
