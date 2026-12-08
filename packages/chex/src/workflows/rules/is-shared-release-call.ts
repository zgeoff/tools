import { findMember } from '../find-member.ts';
import type { Job, RepoMove } from '../types.ts';
import { isWorkflowCall } from './is-workflow-call.ts';
import { sharedReleaseWorkflowFiles } from './shared-release-workflow-files.ts';

// Whether the job calls a shared workflow whose jobs run in the release environment.
export function isSharedReleaseCall(job: Job, move: RepoMove): boolean {
  const uses = findMember(job.definition, 'uses');

  return sharedReleaseWorkflowFiles.some((file) => isWorkflowCall(uses, file, move));
}
