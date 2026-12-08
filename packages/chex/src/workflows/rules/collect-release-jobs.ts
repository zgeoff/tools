import { findMember } from '../find-member.ts';
import type { Job, RepoMove } from '../types.ts';
import { collectConditionTerms } from './collect-condition-terms.ts';
import { collectNeeds } from './collect-needs.ts';
import { findJobEnvironment } from './find-job-environment.ts';
import { isWorkflowCall } from './is-workflow-call.ts';
import { sharedReleaseWorkflowFiles } from './shared-release-workflow-files.ts';

// The jobs of a release: each job in the release environment, and each job that needs one and runs
// only when the release succeeded. In main.yml `release` and each caller of a shared release
// workflow count too, since a caller sets no environment. With no move, callers don't count.
export function collectReleaseJobs(
  jobs: readonly Job[],
  isMainRun: boolean,
  move: RepoMove | undefined,
): Set<string> {
  const releaseJobs = new Set(
    jobs
      .filter(
        (job) =>
          findJobEnvironment(job) === 'release' ||
          (isMainRun && (job.id === 'release' || isSharedReleaseCall(job, move))),
      )
      .map((job) => job.id),
  );

  let hasGrown = true;

  while (hasGrown) {
    hasGrown = false;

    for (const job of jobs) {
      if (!releaseJobs.has(job.id) && isFollowingRelease(job, releaseJobs)) {
        releaseJobs.add(job.id);

        hasGrown = true;
      }
    }
  }

  return releaseJobs;
}

function isSharedReleaseCall(job: Job, move: RepoMove | undefined): boolean {
  if (move === undefined) {
    return false;
  }

  const uses = findMember(job.definition, 'uses');

  return sharedReleaseWorkflowFiles.some((file) => isWorkflowCall(uses, file, move));
}

const statusFunctionPattern = /\b(?:always|cancelled|failure)\s*\(/iu;

// A job that needs a release job runs after the release succeeded, unless its condition names a
// status function, such as always(), which also runs it after a failed or skipped release. Then it
// must say that the release it needs succeeded.
function isFollowingRelease(job: Job, releaseJobs: ReadonlySet<string>): boolean {
  const needed = collectNeeds(job).filter((need) => releaseJobs.has(need));

  if (needed.length === 0) {
    return false;
  }

  const condition = findMember(job.definition, 'if');

  if (typeof condition !== 'string' || !statusFunctionPattern.test(condition)) {
    return true;
  }

  const terms = collectConditionTerms(condition);

  return needed.some((need) => terms?.includes(`needs.${need}.result=='success'`) === true);
}
