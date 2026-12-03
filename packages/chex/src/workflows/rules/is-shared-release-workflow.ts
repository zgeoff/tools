import type { RepoMove, WorkflowContext } from '../types.ts';
import { findJobEnvironment } from './find-job-environment.ts';

// In tools, npm-publish.yml and each workflow but main.yml with a job in the release environment is
// a shared release workflow, which a repo's release job calls. The main run of tools is its own
// release workflow, so its test jobs hold to the rules of any other repo.
export function isSharedReleaseWorkflow(workflow: WorkflowContext, move: RepoMove): boolean {
  return (
    move === 'tools' &&
    !workflow.path.endsWith('/main.yml') &&
    (workflow.path.endsWith('/npm-publish.yml') ||
      workflow.jobs.some((job) => findJobEnvironment(job) === 'release'))
  );
}
