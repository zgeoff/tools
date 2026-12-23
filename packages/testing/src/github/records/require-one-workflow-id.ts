import type { WorkflowRunRecord } from '../types.ts';

export type WorkflowRunIdentity = Pick<
  WorkflowRunRecord,
  'id' | 'repo' | 'workflow' | 'workflowID'
>;

// A workflow file has one ID in its repo, and an ID names one workflow file.
export function requireOneWorkflowID(
  runs: Iterable<WorkflowRunRecord>,
  run: WorkflowRunIdentity,
): void {
  for (const other of runs) {
    const isSameFile = other.repo === run.repo && other.workflow === run.workflow;

    if (other.id !== run.id && isSameFile !== (other.workflowID === run.workflowID)) {
      const message = isSameFile
        ? `the workflow ${run.workflow} has the id ${other.workflowID}`
        : `another workflow has the id ${run.workflowID}`;

      throw new Error(message);
    }
  }
}
