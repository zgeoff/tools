import { findMember } from '../find-member.ts';
import type { Job, MovedRepo, WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { collectNeeds } from './collect-needs.ts';
import { collectReleaseJobs } from './collect-release-jobs.ts';
import { findJobEnvironment } from './find-job-environment.ts';
import { isReleaseCondition } from './is-release-condition.ts';
import { isSharedReleaseCall } from './is-shared-release-call.ts';
import { isSharedReleaseWorkflow } from './is-shared-release-workflow.ts';
import type { RuleFinding } from './types.ts';

export function collectReleaseShapeFindings(
  workflow: WorkflowContext,
  repo: MovedRepo,
): RuleFinding[] {
  const releaseEnvironmentJobs = workflow.jobs.filter(
    (job) => findJobEnvironment(job) === 'release',
  );

  if (!workflow.path.endsWith('/main.yml')) {
    return isSharedReleaseWorkflow(workflow, repo.move)
      ? []
      : releaseEnvironmentJobs.map((job) =>
          buildRuleFinding(
            'release-shape',
            job.line,
            `job ${job.id} uses the release environment outside main.yml; move the job into main.yml, since only the release job of the main run may use it`,
            [job.line],
          ),
        );
  }

  const findings = workflow.jobs
    .filter((job) => findJobEnvironment(job) === 'release' || job.id === 'release')
    .filter((job) => !isReleaseCondition(findMember(job.definition, 'if')))
    .map((job) =>
      buildRuleFinding(
        'release-shape',
        job.line,
        `job ${job.id} releases without the condition of a release; set \`if: \${{ !cancelled() && github.event_name == 'push' && !contains(needs.*.result, 'failure') && !contains(needs.*.result, 'cancelled') }}\`, so a schedule or a dispatch never ships and a failed test job stops it`,
        [job.line],
      ),
    );

  findings.push(
    ...workflow.jobs
      .filter((job) => isSharedReleaseCall(job, repo.move) && hasTagOverride(job))
      .map((job) =>
        buildRuleFinding(
          'release-shape',
          job.line,
          `job ${job.id} sets \`tag\` to more than \`\${{ inputs.tag }}\`; the shared release workflows skip their commit check for an explicit tag, so let only a person's dispatch set it`,
          [job.line],
        ),
      ),
  );

  const release = workflow.jobs.find((job) => job.id === 'release');

  if (release !== undefined) {
    const releaseJobs = collectReleaseJobs(workflow.jobs, true, repo.move);
    const needs = collectNeeds(release);

    const missing = workflow.jobs.filter(
      (job) => !releaseJobs.has(job.id) && !needs.includes(job.id),
    );

    if (missing.length > 0) {
      findings.push(
        buildRuleFinding(
          'release-shape',
          release.line,
          `job release does not need ${missing.map((job) => job.id).join(', ')}; list every test job in its needs, so it ships only a commit they all passed`,
          [release.line],
        ),
      );
    }
  }

  return findings;
}

const dispatchTagPattern = /^\$\{\{\s*(?:github\.event\.)?inputs\.tag\s*\}\}$/u;

// A caller's `tag` skips the shared workflow's check that a release tag points at the run's commit.
// Only a dispatch input is empty on every other run, so it is the one value that keeps the check.
function hasTagOverride(job: Job): boolean {
  const tag = findMember(findMember(job.definition, 'with'), 'tag');

  return tag !== undefined && !(typeof tag === 'string' && dispatchTagPattern.test(tag.trim()));
}
