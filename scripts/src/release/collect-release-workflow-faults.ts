import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { isConditionMet } from './is-condition-met.ts';
import { parseWorkflowJob } from './parse-workflow-job.ts';
import { parseWorkflowStep } from './parse-workflow-step.ts';
import type { WorkflowStepFields } from './parse-workflow-step.ts';

const stepNames = [
  'Decide whether this run may tag',
  'Run release-please',
  'Auto-merge release PRs',
  'Report a tag that names an untested commit',
  'Pick the release outputs',
] as const;

type StepName = (typeof stepNames)[number];

interface ConditionRule {
  readonly name: StepName;

  readonly fault: string;

  // Each case gives the expression values and whether the step must run.
  readonly cases: readonly {
    readonly values: Readonly<Record<string, string>>;
    readonly runs: boolean;
  }[];
}

const conditionRules: readonly ConditionRule[] = [
  {
    name: 'Auto-merge release PRs',
    fault: 'Auto-merge release PRs must run only with an App token and merge on',
    cases: [
      {
        values: {
          'steps.app-token.outputs.token': 'app-token',
          'inputs.merge': 'true',
        },
        runs: true,
      },
      {
        values: {
          'steps.app-token.outputs.token': 'app-token',
          'inputs.merge': 'false',
        },
        runs: false,
      },
      {
        values: { 'steps.app-token.outputs.token': '', 'inputs.merge': 'true' },
        runs: false,
      },
    ],
  },
];

// Checks the job's environment, the step order, the tag gate that the decide
// step feeds to release-please, the steps that may not be skipped, the one step that tags, the condition of the
// guarded step, and the outputs the pick step reads.
export function collectReleaseWorkflowFaults(text: string): string[] {
  const steps = new Map<StepName, WorkflowStepFields>();

  const missing: string[] = [];

  for (const name of stepNames) {
    match(parseWorkflowStep(text, 'release', name))
      .with({ kind: 'parsed' }, (parsed) => {
        steps.set(name, parsed.step);
      })
      .with({ kind: 'missing' }, (result) => {
        missing.push(result.message);
      })
      .exhaustive();
  }

  if (missing.length > 0) {
    return missing;
  }

  const getStep = (name: StepName) => {
    const step = steps.get(name);

    invariant(step, `the loop above parsed ${name}`);

    return step;
  };

  const release = getStep('Run release-please');

  return [
    ...collectEnvironmentFaults(text),
    ...collectOrderFaults(getStep),
    ...collectGateFaults(
      getStep('Decide whether this run may tag'),
      release,
      getStep('Report a tag that names an untested commit'),
    ),
    ...collectAlwaysRunFaults(getStep),
    ...collectSingleTagStepFaults(text, release),
    ...conditionRules.flatMap((rule) => collectConditionFaults(rule, getStep(rule.name))),
    ...collectPickStepFaults(getStep('Pick the release outputs')),
  ];
}

function collectEnvironmentFaults(text: string): string[] {
  const job = parseWorkflowJob(text, 'release');

  return job.kind === 'parsed' && job.job.environment === 'release'
    ? []
    : ['the release job must run in environment: release'];
}

function collectOrderFaults(getStep: (name: StepName) => WorkflowStepFields): string[] {
  const position = (name: StepName) => getStep(name).index;

  return [
    ...(position('Decide whether this run may tag') < position('Run release-please')
      ? []
      : ['Decide whether this run may tag must run before Run release-please']),
    ...(position('Report a tag that names an untested commit') > position('Run release-please')
      ? []
      : ['Report a tag that names an untested commit must run after Run release-please']),
  ];
}

const skipExpression = `\${{ steps.mode.outputs.skip-github-release }}`;

function collectGateFaults(
  decide: WorkflowStepFields,
  release: WorkflowStepFields,
  report: WorkflowStepFields,
): string[] {
  return [
    ...(decide.id === 'mode' ? [] : ['Decide whether this run may tag must have id: mode']),
    ...(decide.run?.includes('run-pick-release-tag-mode.ts') === true
      ? []
      : ['Decide whether this run may tag must run run-pick-release-tag-mode.ts']),
    ...(report.run?.includes('run-verify-release-tags.ts') === true
      ? []
      : ['Report a tag that names an untested commit must run run-verify-release-tags.ts']),
    ...(release.inputs['skip-github-release'] === skipExpression
      ? []
      : [`Run release-please must pass skip-github-release: ${skipExpression}`]),
  ];
}

// A step that the job may skip, or whose failure it ignores, leaves the gate or the check open:
// an empty skip-github-release reads as permission to tag.
function collectAlwaysRunFaults(getStep: (name: StepName) => WorkflowStepFields): string[] {
  const guarded: readonly StepName[] = [
    'Decide whether this run may tag',
    'Run release-please',
    'Report a tag that names an untested commit',
  ];

  const skipped = guarded
    .filter((name) => getStep(name).condition !== null)
    .map((name) => `${name} must run on every call, with no if:`);

  const ignored = guarded
    .filter((name) => {
      const continueOnError = getStep(name).continueOnError;

      return continueOnError !== null && continueOnError !== 'false';
    })
    .map((name) => `${name} must not set continue-on-error`);

  return [...skipped, ...ignored];
}

const releaseAction = 'googleapis/release-please-action';

// A second step on the release-please action would tag with no gate, and could name a commit
// newer than the tested one. Another action in its place would tag with no gate too.
function collectSingleTagStepFaults(text: string, release: WorkflowStepFields): string[] {
  const job = parseWorkflowJob(text, 'release');

  if (job.kind === 'missing' || release.uses === null || nameOf(release.uses) !== releaseAction) {
    return [`Run release-please must use ${releaseAction}`];
  }

  const users = job.job.stepActions.filter(
    (uses) => uses !== null && nameOf(uses) === releaseAction,
  );

  return users.length === 1
    ? []
    : [
        `${String(users.length)} steps use ${releaseAction}, but only Run release-please may, so no step tags a commit newer than the tested one`,
      ];
}

function nameOf(uses: string): string {
  return uses.split('@')[0] ?? uses;
}

function collectConditionFaults(rule: ConditionRule, step: WorkflowStepFields): string[] {
  const condition = step.condition;

  if (condition === null) {
    return [rule.fault];
  }

  const holds = rule.cases.every(
    (example) =>
      isConditionMet(condition, new Map(Object.entries(example.values))) === example.runs,
  );

  return holds ? [] : [rule.fault];
}

const outputsExpression = `\${{ toJSON(steps.release.outputs) }}`;

function collectPickStepFaults(pick: WorkflowStepFields): string[] {
  return pick.env['RELEASE_OUTPUTS'] === outputsExpression
    ? []
    : [`Pick the release outputs must read RELEASE_OUTPUTS as ${outputsExpression}`];
}
