import { laneNames } from '../../ci-plan/plan-check-scripts.ts';
import { collectRunCommands } from '../collect-run-commands.ts';
import { collectRunnerLabels } from '../collect-runner-labels.ts';
import { collectSteps } from '../collect-steps.ts';
import { expressionOpening } from '../constants.ts';
import { findHeavyRunner } from '../find-heavy-runner.ts';
import { findMember } from '../find-member.ts';
import { pullRequestTriggers } from '../pull-request-triggers.ts';
import { toUnwrappedCommand } from '../to-unwrapped-command.ts';
import type { Job, WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { findImageBuild } from './find-image-build.ts';
import { findMatrixRunner } from './find-matrix-runner.ts';
import { isARMLabel } from './is-arm-label.ts';
import type { RuleFinding } from './types.ts';

export function collectMainOnlyJobFindings(workflow: WorkflowContext): RuleFinding[] {
  const trigger = pullRequestTriggers.find((name) => workflow.triggers.has(name));

  if (trigger === undefined) {
    return [];
  }

  return workflow.jobs.flatMap((job) => {
    const reason = findMainOnlyReason(job);

    return reason === undefined
      ? []
      : [
          buildRuleFinding(
            'main-only-job-in-pr',
            job.line,
            `job ${job.id} ${reason}, in a workflow that runs on ${trigger}; move it to main.yml, or keep the work inside a test script that holds the PR's 5 minutes`,
            [job.line],
          ),
        ];
  });
}

const kvmSetupCommands = new Set(['scripts/ci/check-kvm.sh', 'scripts/open-kvm.sh', 'ci:open-kvm']);

// These print their arguments, so a path or a command name after them runs nothing.
const textCommands = new Set(['echo', 'printf']);

const vmAndSystemCommandPattern =
  /^(?:qemu(?:-.+)?|firecracker|virsh|vagrant|multipass|limactl|zfs|zpool|systemctl|systemd-.+|machinectl)$/u;

function findMainOnlyReason(job: Job): string | undefined {
  const runsOn = findMember(job.definition, 'runs-on');
  const runner = findHeavyRunner(runsOn) ?? findArmRunner(runsOn) ?? findMatrixRunner(job);

  if (runner !== undefined) {
    return `runs on ${runner}, which is not an ubuntu x64 runner`;
  }

  const build = findImageBuild(job);

  if (build !== undefined) {
    return `builds an image or binary with ${build}`;
  }

  const commands = collectSteps(job).flatMap((step) => {
    const run = findMember(step, 'run');

    return typeof run === 'string'
      ? collectRunCommands(run).map((words) => toUnwrappedCommand(words.map((word) => word.text)))
      : [];
  });

  const kvm = commands
    .filter(([name]) => !textCommands.has(name ?? ''))
    .flat()
    .find((word) => word.includes('/dev/kvm') || kvmSetupCommands.has(word));

  if (kvm !== undefined) {
    return `uses ${kvm}`;
  }

  const system = commands.find(
    ([name]) => name !== undefined && vmAndSystemCommandPattern.test(name),
  );

  if (system?.[0] !== undefined) {
    return `runs ${system[0]}, which needs a VM, ZFS or systemd`;
  }

  return isLaneMatrix(job, commands) ? 'is a matrix whose entries run test lanes' : undefined;
}

function findArmRunner(runsOn: unknown): string | undefined {
  const labels = collectRunnerLabels(runsOn);

  return labels.some((label) => label.includes(expressionOpening))
    ? undefined
    : labels.find((label) => isARMLabel(label));
}

const laneScripts = new Set(laneNames.map((lane) => `test:${lane}`));

function isLaneMatrix(job: Job, commands: readonly (readonly string[])[]): boolean {
  const matrix = findMember(findMember(job.definition, 'strategy'), 'matrix');

  if (matrix === undefined) {
    return false;
  }

  const values = collectStrings(matrix);

  return (
    commands.some((words) => words.some((word) => laneScripts.has(word))) ||
    values.some((value) => laneScripts.has(value) || laneNames.includes(value))
  );
}

function collectStrings(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }

  return typeof value === 'object' && value !== null
    ? Object.values(value).flatMap((member: unknown) => collectStrings(member))
    : [];
}
