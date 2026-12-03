import { collectExpressionReferences } from './collect-expression-references.ts';
import { findMember } from './find-member.ts';
import { getTopLevelLine } from './get-top-level-line.ts';
import { pullRequestTriggers } from './pull-request-triggers.ts';
import type { Job, WorkflowContext, WorkflowFinding } from './types.ts';

export function collectConcurrencyFindings(context: WorkflowContext): WorkflowFinding[] {
  const deployJobs = context.jobs.filter((job) => isDeployJob(job));
  const workflowConcurrency = findMember(context.workflow, 'concurrency');

  return [
    ...deployJobs.flatMap((job) => collectDeployFindings(context, job, workflowConcurrency)),
    ...(isChecksWorkflow(context)
      ? collectChecksFindings(context, deployJobs, workflowConcurrency)
      : []),
  ];
}

const deployJobPattern = /release|deploy|migrate/iu;

function isDeployJob(job: Job): boolean {
  const name = findMember(job.definition, 'name');

  return deployJobPattern.test(job.id) || (typeof name === 'string' && deployJobPattern.test(name));
}

function collectDeployFindings(
  context: WorkflowContext,
  job: Job,
  workflowConcurrency: unknown,
): WorkflowFinding[] {
  const concurrency = findMember(job.definition, 'concurrency');
  const isQueued = isQueueGroup(concurrency ?? workflowConcurrency);

  return [
    ...(isQueued
      ? []
      : [
          {
            path: context.path,
            line: job.line,
            message: `job ${job.id} releases or deploys, so it or its workflow sets a concurrency group with cancel-in-progress: false`,
          },
        ]),
    ...(isCancelling(workflowConcurrency)
      ? [
          {
            path: context.path,
            line: getTopLevelLine(context.lines, 'concurrency'),
            message: `the workflow-level cancel-in-progress: true can cancel job ${job.id}, which releases or deploys; set each concurrency group per job`,
          },
        ]
      : []),
  ];
}

function isQueueGroup(concurrency: unknown): boolean {
  return (
    typeof findMember(concurrency, 'group') === 'string' &&
    findMember(concurrency, 'cancel-in-progress') === false
  );
}

function isCancelling(concurrency: unknown): boolean {
  return findMember(concurrency, 'cancel-in-progress') === true;
}

function isChecksWorkflow(context: WorkflowContext): boolean {
  return context.triggers.has('pull_request') || context.triggers.has('push');
}

function collectChecksFindings(
  context: WorkflowContext,
  deployJobs: readonly Job[],
  workflowConcurrency: unknown,
): WorkflowFinding[] {
  const otherJobs = context.jobs.filter((job) => !deployJobs.includes(job));

  const isEveryJobCovered =
    otherJobs.length > 0 &&
    otherJobs.every((job) => isChecksGroup(context, findMember(job.definition, 'concurrency')));

  const isCovered = isChecksGroup(context, workflowConcurrency) || isEveryJobCovered;

  const workflowFindings =
    deployJobs.length > 0 || isCovered
      ? []
      : [
          {
            path: context.path,
            line: getTopLevelLine(context.lines, 'on'),
            message:
              'a checks workflow, which runs on pull_request or push, sets concurrency with cancel-in-progress: true; a gate that runs only on a push to main may instead group by github.sha and never cancel',
          },
        ];

  // A main gate whose workflow-level group never cancels queues every run, so no job beside the
  // release needs a cancelling group of its own: a newer run cancels nothing.
  const isMainQueue = isMainGate(context) && isQueueGroup(workflowConcurrency);

  const jobFindings =
    deployJobs.length === 0 || isMainQueue
      ? []
      : otherJobs
          .filter((job) => !isChecksGroup(context, findMember(job.definition, 'concurrency')))
          .map((job) => ({
            path: context.path,
            line: job.line,
            message: `job ${job.id} runs in a checks workflow beside a release or deploy job, so it sets a job-level concurrency group with cancel-in-progress: true`,
          }));

  // A workflow-level group that never cancels queues the release or deploy jobs, and the job-level
  // groups decide which checks cancel, so a per-run value there only keeps two runs apart.
  const isDeployQueue = deployJobs.length > 0 && isQueueGroup(workflowConcurrency);

  return [
    ...workflowFindings,
    ...jobFindings,
    ...(isDeployQueue
      ? []
      : collectPerRunGroupFindings(
          context,
          workflowConcurrency,
          getTopLevelLine(context.lines, 'concurrency'),
        )),
    ...otherJobs.flatMap((job) =>
      collectPerRunGroupFindings(context, findMember(job.definition, 'concurrency'), job.line),
    ),
  ];
}

function isChecksGroup(context: WorkflowContext, concurrency: unknown): boolean {
  return (
    isCancelling(concurrency) ||
    isGateGroup(context, concurrency) ||
    isDispatchGroup(context, concurrency) ||
    findPushSplitGroup(context, concurrency) !== undefined
  );
}

function isGateGroup(context: WorkflowContext, concurrency: unknown): boolean {
  const group = findMember(concurrency, 'group');
  const cancel = findMember(concurrency, 'cancel-in-progress');

  return (
    isMainGate(context) &&
    typeof group === 'string' &&
    collectExpressionReferences(group).includes('github.sha') &&
    (cancel === undefined || cancel === false)
  );
}

// A gate on main runs once for each commit, so a newer commit must not cancel the older run.
function isMainGate(context: WorkflowContext): boolean {
  return (
    !pullRequestTriggers.some((name) => context.triggers.has(name)) &&
    hasPushBranches(context) &&
    isPushLimitedToMain(context)
  );
}

function hasPushBranches(context: WorkflowContext): boolean {
  const push = findMember(findMember(context.workflow, 'on'), 'push');

  return [findMember(push, 'branches')].flat().length > 0;
}

// A workflow with no push trigger has no push run to limit.
function isPushLimitedToMain(context: WorkflowContext): boolean {
  const push = findMember(findMember(context.workflow, 'on'), 'push');
  const branches = [findMember(push, 'branches')].flat();

  return (
    !context.triggers.has('push') ||
    (branches.length > 0 && branches.every((branch) => branch === 'main'))
  );
}

// A dispatched run whose group is a run-unique value shares the group with no other run, so no run
// cancels it, and every other run still cancels.
function isDispatchGroup(context: WorkflowContext, concurrency: unknown): boolean {
  const group = findMember(concurrency, 'group');

  return (
    typeof group === 'string' &&
    findNonDispatchGroup(group) !== undefined &&
    isCancellingOutsideDispatch(context, findMember(concurrency, 'cancel-in-progress'))
  );
}

// GitHub reads `a && b || c` as `(a && b) || c`, so a dispatched run takes its group from b and
// every other run from c. A `||` inside b ends b early, so b no longer reads as one value.
const dispatchGroupPattern =
  /^(?<prefix>[^$]*)\$\{\{\s*github\.event_name\s*==\s*'workflow_dispatch'\s*&&(?<dispatch>.+?)\|\|(?<other>.+)\}\}(?<suffix>[^$]*)$/su;

// Two dispatches at one commit share github.sha, and github.run_attempt starts at 1 in each run.
const dispatchRunValues = new Set(['github.run_id', 'github.run_number']);

// Returns the group a run other than a dispatched one reads, when a dispatched run's group is a
// lone run-unique value.
function findNonDispatchGroup(group: string): string | undefined {
  const split = dispatchGroupPattern.exec(group)?.groups;

  return split !== undefined && dispatchRunValues.has((split['dispatch'] ?? '').trim())
    ? `${split['prefix'] ?? ''}\${{ ${split['other'] ?? ''} }}${split['suffix'] ?? ''}`
    : undefined;
}

function isCancellingOutsideDispatch(context: WorkflowContext, cancel: unknown): boolean {
  const events = [...context.triggers].filter((event) => event !== 'workflow_dispatch');

  return (
    cancel === true ||
    (typeof cancel === 'string' && events.every((event) => isEventExpressionTrue(cancel, event)))
  );
}

const wholeExpressionPattern = /^\s*\$\{\{(?<body>.*)\}\}\s*$/su;
const eventTestPattern = /^\s*github\.event_name\s*(?<operator>==|!=)\s*'(?<event>[^']*)'\s*$/u;

// Reads only github.event_name tests joined by ||; any other expression counts as false.
function isEventExpressionTrue(text: string, event: string): boolean {
  const body = wholeExpressionPattern.exec(text)?.groups?.['body'];
  const terms = body === undefined ? [] : body.split('||');

  const tests = terms.flatMap((term) => {
    const test = eventTestPattern.exec(term)?.groups;

    return test === undefined ? [] : [test];
  });

  return (
    tests.length > 0 &&
    tests.length === terms.length &&
    tests.some((test) => (test['operator'] === '==') === (test['event'] === event))
  );
}

// A pull-request run takes its group from the first value, so a newer run of its ref cancels it.
// A push run to main takes the second, which may hold github.sha, so no push run cancels another.
// Only those two events may trigger it, because any other event takes the second group.
const pushSplitGroupPattern = /^(?<prefix>[^$]*)\$\{\{(?<body>.+)\}\}(?<suffix>[^$]*)$/su;
const pullRequestTestPattern = /^github\.event_name\s*==\s*'pull_request'$/u;
const pushSplitCancelPattern = /^\s*\$\{\{\s*github\.event_name\s*==\s*'pull_request'\s*\}\}\s*$/u;

interface PushSplitGroup {
  pullRequest: string;
  push: string;
}

function findPushSplitGroup(
  context: WorkflowContext,
  concurrency: unknown,
): PushSplitGroup | undefined {
  const group = findMember(concurrency, 'group');
  const cancel = findMember(concurrency, 'cancel-in-progress');
  const parts = typeof group === 'string' ? pushSplitGroupPattern.exec(group)?.groups : undefined;
  const split = splitTopLevel(parts?.['body'] ?? '');
  const [test = '', pullRequest = '', push = ''] = split?.operands ?? [];
  const prefix = parts?.['prefix'] ?? '';
  const suffix = parts?.['suffix'] ?? '';

  return typeof cancel === 'string' &&
    pushSplitCancelPattern.test(cancel) &&
    split?.operators.join('') === '&&||' &&
    pullRequestTestPattern.test(test.trim()) &&
    isPullRequestGroup(`\${{ ${pullRequest} }}`) &&
    context.triggers.size === 2 &&
    context.triggers.has('pull_request') &&
    context.triggers.has('push') &&
    isPushLimitedToMain(context)
    ? {
        pullRequest: `${prefix}\${{ ${pullRequest} }}${suffix}`,
        push: `${prefix}\${{ ${push} }}${suffix}`,
      }
    : undefined;
}

interface TopLevelSplit {
  operands: string[];
  operators: string[];
}

// Splits an expression at the `&&` and `||` outside string literals and brackets; returns undefined
// when a quote or bracket does not close.
function splitTopLevel(body: string): TopLevelSplit | undefined {
  const operands: string[] = [];
  const operators: string[] = [];
  let depth = 0;
  let inString = false;
  let start = 0;

  for (let index = 0; index < body.length; index += 1) {
    const char = body.charAt(index);
    const pair = body.slice(index, index + 2);

    if (char === "'") {
      inString = !inString;
    } else if (!inString && (char === '(' || char === '[')) {
      depth += 1;
    } else if (!inString && (char === ')' || char === ']')) {
      depth -= 1;
    } else if (!inString && depth === 0 && (pair === '&&' || pair === '||')) {
      operands.push(body.slice(start, index));
      operators.push(pair);

      start = index + 2;
      index += 1;
    }
  }

  operands.push(body.slice(start));

  return inString || depth !== 0 ? undefined : { operands, operators };
}

// A group that can be empty makes GitHub fall through to the push group, so it must name the ref.
function isPullRequestGroup(expression: string): boolean {
  const references = collectExpressionReferences(expression);

  return references.includes('github.ref') || references.includes('github.head_ref');
}

// A value that differs between two runs on the same branch gives each run its own group, which no
// later run cancels.
const perRunValues = ['github.sha', 'github.run_id', 'github.run_number', 'github.run_attempt'];

function collectPerRunGroupFindings(
  context: WorkflowContext,
  concurrency: unknown,
  line: number,
): WorkflowFinding[] {
  const group = findMember(concurrency, 'group');
  const pushSplit = findPushSplitGroup(context, concurrency);
  const checked = typeof group === 'string' ? (findNonDispatchGroup(group) ?? group) : '';
  const references = collectExpressionReferences(pushSplit?.pullRequest ?? checked);
  const pushReferences = collectExpressionReferences(pushSplit?.push ?? '');
  const allowed = isGateGroup(context, concurrency) ? 'github.sha' : undefined;

  const perRun = perRunValues.find(
    (value) =>
      (value !== allowed && references.includes(value)) ||
      (value !== 'github.sha' && pushReferences.includes(value)),
  );

  return perRun === undefined
    ? []
    : [
        {
          path: context.path,
          line,
          message: `the concurrency group holds ${perRun}, so no newer run cancels this one`,
        },
      ];
}
