import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { AppRecord, CheckRunRecord } from '../types.ts';
import { renderIntegration } from './render-integration.ts';
import { toNodeID } from './to-node-id.ts';

export function renderCheckRun(
  call: RepoCall,
  run: CheckRunRecord,
): components['schemas']['check-run'] {
  const url = `${call.apiBase}/repos/${run.repo}/check-runs/${run.id}`;

  // A seed may name an app it never seeded, and the run still says which app ran it.
  const app =
    run.appID === null ? null : (call.state.apps.get(run.appID) ?? buildUnseededApp(run.appID));

  const html = `${call.htmlBase}/${run.repo}/runs/${run.id}`;

  return {
    id: run.id,
    head_sha: run.sha,
    node_id: toNodeID('CheckRun', run.id),
    external_id: run.externalID,
    url,
    html_url: html,
    details_url: run.detailsURL ?? html,
    status: run.status,
    conclusion: run.conclusion,
    started_at: run.startedAt,
    completed_at: run.completedAt,
    output: {
      title: run.title,
      summary: run.summary,
      text: run.text,
      annotations_count: 0,
      annotations_url: `${url}/annotations`,
    },
    name: run.name,
    check_suite: { id: run.suiteID },
    app: app === null ? null : renderIntegration(call, app),
    pull_requests: [],
  };
}

function buildUnseededApp(id: number): AppRecord {
  return { id, clientID: `Iv1.app${id}`, slug: `app-${id}`, name: `app-${id}`, privateKey: '' };
}
