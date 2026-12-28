import { findMember } from '../find-member.ts';
import { getTopLevelLine } from '../get-top-level-line.ts';
import type { Job, MovedRepo, WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { collectNeeds } from './collect-needs.ts';
import { collectReleaseJobs } from './collect-release-jobs.ts';
import { findShippedBuild } from './find-shipped-build.ts';
import { isWorkflowCall } from './is-workflow-call.ts';
import type { RuleFinding } from './types.ts';

const settingsFile = '.github/ci.yml';

export function collectMainRunShapeFindings(
  workflow: WorkflowContext,
  repo: MovedRepo,
): RuleFinding[] {
  if (!workflow.path.endsWith('/main.yml')) {
    return [];
  }

  const jobsLine = getTopLevelLine(workflow.lines, 'jobs');
  const nameLine = getTopLevelLine(workflow.lines, 'name');

  const checksJobs = workflow.jobs.filter((job) =>
    isWorkflowCall(findMember(job.definition, 'uses'), 'checks.yml', repo.move),
  );

  const pickJobs = workflow.jobs.filter((job) =>
    isWorkflowCall(findMember(job.definition, 'uses'), 'pick-tests.yml', repo.move),
  );

  const slowTests = repo.plan.kind === 'planned' ? repo.plan.plan.slowTests : {};
  const faults: RuleFinding[] = [];

  if (findMember(workflow.workflow, 'name') !== 'Main') {
    faults.push(
      buildRuleFinding(
        'main-run-shape',
        nameLine,
        'the workflow is not named `Main`; set `name: Main`, which audit-fix and repo sync match',
        [nameLine],
      ),
    );
  }

  if (checksJobs.length === 0) {
    faults.push(
      buildRuleFinding(
        'main-run-shape',
        jobsLine,
        'no job calls checks.yml; add a job that calls it, so every main run repeats the fast checks',
        [jobsLine],
      ),
    );
  }

  if (pickJobs.length === 0) {
    faults.push(
      buildRuleFinding(
        'main-run-shape',
        jobsLine,
        'no job calls pick-tests.yml; add a job that calls it, so each run picks its slow tests',
        [jobsLine],
      ),
    );
  }

  if (repo.plan.kind === 'invalid') {
    faults.push({
      ...buildRuleFinding(
        'main-run-shape',
        1,
        `${settingsFile} is invalid, so its slow-tests cannot be checked: ${repo.plan.errors.join(' ')}`,
        [],
      ),
      path: settingsFile,
    });

    return faults;
  }

  const releaseJobs = collectReleaseJobs(workflow.jobs, true);
  const gateIDs = [...checksJobs, ...pickJobs].map((job) => job.id);

  const gates = new Set(gateIDs);

  const slowJobs = workflow.jobs.filter((job) => !gates.has(job.id) && !releaseJobs.has(job.id));

  for (const job of slowJobs) {
    faults.push(...collectSlowJobFindings(job, gateIDs, slowTests));
  }

  const jobIDs = new Set(workflow.jobs.map((job) => job.id));

  for (const name of Object.keys(slowTests).filter((entry) => !jobIDs.has(entry))) {
    const line =
      repo.planLines.findIndex((text) =>
        new RegExp(`^\\s+${RegExp.escape(name)}:`, 'u').test(text),
      ) + 1;

    faults.push({
      ...buildRuleFinding(
        'main-run-shape',
        line || 1,
        `the slow-tests entry "${name}" names no job of main.yml; add the job or remove the entry`,
        [],
      ),
      path: settingsFile,
    });
  }

  return faults;
}

function collectSlowJobFindings(
  job: Job,
  gateIDs: readonly string[],
  slowTests: Readonly<Record<string, unknown>>,
): RuleFinding[] {
  const needs = collectNeeds(job);
  const missing = gateIDs.filter((id) => !needs.includes(id));
  const entry = slowTests[job.id];
  const findings: RuleFinding[] = [];

  if (missing.length > 0) {
    findings.push(
      buildRuleFinding(
        'main-run-shape',
        job.line,
        `slow test ${job.id} does not need ${missing.join(' and ')}; add ${missing.length === 1 ? 'it' : 'both'} to its needs itself, since GitHub exposes the outputs of a direct need only, so it runs after the fast checks and reads the picked tests`,
        [job.line],
      ),
    );
  }

  if (entry === undefined) {
    findings.push(
      buildRuleFinding(
        'main-run-shape',
        job.line,
        `slow test ${job.id} has no entry in slow-tests of ${settingsFile}; add one, as always, always-except-image-pins, daily or run-when-changed`,
        [job.line],
      ),
    );
  } else if (entry !== 'always' && entry !== 'always-except-image-pins') {
    const build = findShippedBuild(job);

    if (build !== undefined) {
      findings.push(
        buildRuleFinding(
          'main-run-shape',
          job.line,
          `job ${job.id} builds what ships, with ${build}, so its slow-tests entry must be always, or always-except-image-pins when each push that skips it only pins images an earlier run built; change it, so what ships was built and tested`,
          [job.line],
        ),
      );
    }
  }

  return findings;
}
