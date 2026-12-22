import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { WorkflowRunRecord } from '../types.ts';
import { renderRepo } from './render-repo.ts';
import { toNodeID } from './to-node-id.ts';

export function renderWorkflowRun(
  call: RepoCall,
  run: WorkflowRunRecord,
): components['schemas']['workflow-run'] {
  const repoURL = `${call.apiBase}/repos/${run.repo}`;
  const url = `${repoURL}/actions/runs/${run.id}`;

  // The minimal repository types license more narrowly than the full one, and both send null.
  const repo = { ...renderRepo(call, call.repo), license: null };
  const commit = call.state.commits.get(run.repo)?.get(run.sha);

  return {
    id: run.id,
    node_id: toNodeID('WorkflowRun', run.id),
    name: run.name,
    head_branch: run.branch,
    head_sha: run.sha,
    path: `.github/workflows/${run.workflow}`,
    display_title: commit?.message.split('\n')[0] ?? run.name,
    run_number: run.runNumber,
    run_attempt: run.runAttempt,
    event: run.event,
    status: run.status,
    conclusion: run.conclusion,
    workflow_id: run.workflowID,
    url,
    html_url: `${call.htmlBase}/${run.repo}/actions/runs/${run.id}`,
    pull_requests: [],
    created_at: run.createdAt,
    updated_at: run.updatedAt,
    jobs_url: `${url}/jobs`,
    logs_url: `${url}/logs`,
    check_suite_url: `${repoURL}/check-suites/${run.id}`,
    artifacts_url: `${url}/artifacts`,
    cancel_url: `${url}/cancel`,
    rerun_url: `${url}/rerun`,
    previous_attempt_url: null,
    workflow_url: `${repoURL}/actions/workflows/${run.workflowID}`,
    head_commit:
      commit === undefined
        ? null
        : {
            id: commit.sha,
            tree_id: commit.tree,
            message: commit.message,
            timestamp: commit.author.date,
            author: { name: commit.author.name, email: commit.author.email },
            committer: { name: commit.committer.name, email: commit.committer.email },
          },
    repository: repo,
    head_repository: repo,
  };
}
