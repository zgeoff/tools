import type { operations } from '@octokit/openapi-types';
import { resolveRef } from '../git/resolve-ref.ts';
import { answerError } from '../http/answer-error.ts';
import { answerJSON } from '../http/answer-json.ts';
import { pickPage } from '../http/answer-page.ts';
import type { RepoCall } from '../http/types.ts';
import { renderCheckRun } from '../render/render-check-run.ts';
import { collectOldestRuns } from '../state/collect-oldest-runs.ts';
import type { CheckRunRecord } from '../types.ts';

type CheckRunList =
  operations['checks/list-for-ref']['responses'][200]['content']['application/json'];

export function answerCheckRuns(call: RepoCall): Response {
  const ref = call.params['ref'] ?? '';
  const sha = resolveRef(call.state, call.repo.fullName, ref)?.sha;

  if (sha === undefined) {
    return answerError(422, `No commit found for SHA: ${ref}`);
  }

  const query = call.url.searchParams;

  const matching = [...call.state.checkRuns.values()].filter(
    (run) =>
      run.repo === call.repo.fullName &&
      run.sha === sha &&
      isAsked(query.get('check_name'), run.name) &&
      isAsked(query.get('status'), run.status) &&
      isAsked(query.get('app_id'), String(run.appID)),
  );

  const runs =
    query.get('filter') === 'all' ? matching : collectLatest(collectOldestRuns(matching));

  const page = pickPage(call, runs);

  const answer: CheckRunList = {
    total_count: runs.length,
    check_runs: page.items.map((run) => renderCheckRun(call, run)),
  };

  return answerJSON(answer, 200, page.headers);
}

function isAsked(wanted: string | null, value: string): boolean {
  return wanted === null || wanted === value;
}

// The newest run of each name in each check suite. A suite belongs to one app, but a seed can give
// two apps the same one.
function collectLatest(runs: readonly CheckRunRecord[]): CheckRunRecord[] {
  return [
    ...new Map(runs.map((run) => [`${run.appID}\0${run.suiteID}\0${run.name}`, run])).values(),
  ];
}
