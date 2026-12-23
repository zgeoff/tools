import type { components } from '@octokit/openapi-types';
import { answerJSON } from '../http/answer-json.ts';
import { answerNotFound } from '../http/answer-not-found.ts';
import { pickPage } from '../http/answer-page.ts';
import type { RepoCall, Route } from '../http/types.ts';
import { renderWorkflowRun } from '../render/render-workflow-run.ts';
import { isInTimeRange } from './is-in-time-range.ts';

const actionsRead = { name: 'actions', level: 'read' } as const;

export const workflowRunRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/actions/runs/{id}',
    auth: actionsRead,
    answer: (call) => {
      const run = call.state.workflowRuns.get(Number(call.params['id']));

      return run?.repo === call.repo.fullName
        ? answerJSON(renderWorkflowRun(call, run))
        : answerNotFound();
    },
  },
  {
    method: 'GET',
    path: '/repos/{owner}/{repo}/actions/workflows/{workflow}/runs',
    auth: actionsRead,
    answer: answerWorkflowRuns,
  },
];

// The runs of one workflow, by its file name or its id, the newest first.
function answerWorkflowRuns(call: RepoCall): Response {
  const wanted = call.params['workflow'] ?? '';

  const ofWorkflow = [...call.state.workflowRuns.values()].filter(
    (run) =>
      run.repo === call.repo.fullName &&
      (run.workflow === wanted || String(run.workflowID) === wanted),
  );

  if (ofWorkflow.length === 0) {
    return answerNotFound();
  }

  const query = call.url.searchParams;
  const status = query.get('status');
  const created = query.get('created');

  const runs = ofWorkflow
    .filter(
      (run) =>
        isAsked(query.get('branch'), run.branch) &&
        isAsked(query.get('event'), run.event) &&
        isAsked(query.get('head_sha'), run.sha) &&
        (status === null || run.status === status || run.conclusion === status) &&
        (created === null || isInTimeRange(run.createdAt, created)),
    )
    .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id - left.id);

  const page = pickPage(call, runs);

  const answer: {
    total_count: number;
    workflow_runs: components['schemas']['workflow-run'][];
  } = {
    total_count: runs.length,
    workflow_runs: page.items.map((run) => renderWorkflowRun(call, run)),
  };

  return answerJSON(answer, 200, page.headers);
}

function isAsked(wanted: string | null, value: string): boolean {
  return wanted === null || wanted === value;
}
