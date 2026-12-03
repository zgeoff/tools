import { findMember } from '../find-member.ts';
import { getTopLevelLine } from '../get-top-level-line.ts';
import type { WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import type { RuleFinding } from './types.ts';

const sharedGroup =
  "github.event_name == 'push' && 'main-run-push' || format('main-run-{0}', github.run_id)";

export function collectMainRunConcurrencyFindings(workflow: WorkflowContext): RuleFinding[] {
  if (!workflow.path.endsWith('/main.yml')) {
    return [];
  }

  const concurrency = findMember(workflow.workflow, 'concurrency');
  const onLine = getTopLevelLine(workflow.lines, 'on');

  const concurrencyLine =
    concurrency === undefined ? onLine : getTopLevelLine(workflow.lines, 'concurrency');

  const allowAt = [onLine, concurrencyLine];
  const group = typeof concurrency === 'string' ? concurrency : findMember(concurrency, 'group');
  const queue = findMember(concurrency, 'queue');
  const faults: string[] = [];

  if (typeof group !== 'string' || !isSharedGroup(group)) {
    faults.push(
      `the group is not the shared expression; write \`group: \${{ ${sharedGroup} }}\`, so pushes queue in one group and each schedule or dispatch run gets its own`,
    );
  }

  if (isCancelling(concurrency)) {
    faults.push(
      'cancel-in-progress is not false; set it to false, since a main run is never cancelled',
    );
  }

  if (queue === 'max') {
    faults.push(
      'queue: max is set at the workflow level; remove it, since only the release job queues every run',
    );
  }

  const workflowFindings = faults.map((fault) =>
    buildRuleFinding('main-run-concurrency', concurrencyLine, fault, allowAt),
  );

  // A job's own group replaces the workflow's, so a job that cancels can stop a push run.
  const jobFindings = workflow.jobs
    .filter((job) => isCancelling(findMember(job.definition, 'concurrency')))
    .map((job) =>
      buildRuleFinding(
        'main-run-concurrency',
        job.line,
        `job ${job.id} sets a cancel-in-progress that is not false; set it to false, since a main run is never cancelled`,
        [job.line],
      ),
    );

  return [...workflowFindings, ...jobFindings];
}

const wholeExpressionPattern = /^\s*\$\{\{(?<body>.*)\}\}\s*$/su;

// A group with no `${{ }}` is text, which every event shares.
function isSharedGroup(group: string): boolean {
  const body = wholeExpressionPattern.exec(group)?.groups?.['body'];

  return body !== undefined && body.trim().replaceAll(/\s+/gu, ' ') === sharedGroup;
}

// A missing cancel-in-progress never cancels.
function isCancelling(concurrency: unknown): boolean {
  const cancel = findMember(concurrency, 'cancel-in-progress');

  return cancel !== undefined && cancel !== false && cancel !== 'false';
}
