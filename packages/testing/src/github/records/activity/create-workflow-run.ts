import { buildKey } from '../../state/build-key.ts';
import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { WorkflowRunRecord, WorkflowRunSeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';

export function createWorkflowRun(state: FakeState, input: WorkflowRunSeed): WorkflowRunRecord {
  const repo = state.repos.get(input.repo);

  if (repo === undefined) {
    throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
  }

  const id = createID(state, 'workflow run', input.id);
  const workflow = input.workflow ?? 'main.yml';

  const known = [...state.workflowRuns.values()].find(
    (run) => run.repo === input.repo && run.workflow === workflow,
  );

  const isTaken = [...state.workflowRuns.values()].some(
    (run) =>
      run.workflowID === input.workflowID && (run.repo !== input.repo || run.workflow !== workflow),
  );

  if (isTaken) {
    throw new Error(`another workflow has the id ${input.workflowID}`);
  }

  const branch = input.branch ?? repo.defaultBranch;
  const conclusion = input.conclusion ?? null;
  const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));

  const value: WorkflowRunRecord = {
    name: workflow,
    event: 'push',
    runAttempt: 1,
    ...input,
    id,
    workflow,
    workflowID: createID(state, 'workflow', input.workflowID ?? known?.workflowID),
    branch,
    sha: input.sha ?? state.branches.get(buildKey(input.repo, branch))?.sha ?? '0'.repeat(40),
    status: input.status ?? (conclusion === null ? 'queued' : 'completed'),
    conclusion,
    runNumber: createID(state, `run:${input.repo}:${workflow}`, input.runNumber),
    createdAt,
    updatedAt: toTimestamp(input.updatedAt ?? createdAt),
  };

  return addRecord(state.workflowRuns, id, value, 'workflow run');
}
