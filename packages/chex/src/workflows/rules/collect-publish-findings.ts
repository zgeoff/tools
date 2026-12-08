import { collectRunCommands } from '../collect-run-commands.ts';
import { collectSteps } from '../collect-steps.ts';
import { findMember } from '../find-member.ts';
import { toUnwrappedCommand } from '../to-unwrapped-command.ts';
import type { Job, MovedRepo, RepoMove, WorkflowContext } from '../types.ts';
import { buildRuleFinding } from './build-rule-finding.ts';
import { collectReleaseJobs } from './collect-release-jobs.ts';
import { isSharedReleaseWorkflow } from './is-shared-release-workflow.ts';
import { isWorkflowCall } from './is-workflow-call.ts';
import type { RuleFinding } from './types.ts';

export function collectPublishFindings(workflow: WorkflowContext, repo: MovedRepo): RuleFinding[] {
  if (isSharedReleaseWorkflow(workflow, repo.move)) {
    return [];
  }

  const releaseJobs = collectReleaseJobs(
    workflow.jobs,
    workflow.path.endsWith('/main.yml'),
    undefined,
  );

  return workflow.jobs
    .filter((job) => !releaseJobs.has(job.id))
    .flatMap((job) => {
      const publish = findPublish(job, repo.move);

      return publish === undefined
        ? []
        : [
            buildRuleFinding(
              'publish-outside-release',
              job.line,
              `job ${job.id} publishes with ${publish}, outside the release job; move the publish into the release job of main.yml`,
              [job.line],
            ),
          ];
    });
}

function findPublish(job: Job, move: RepoMove): string | undefined {
  if (isWorkflowCall(findMember(job.definition, 'uses'), 'npm-publish.yml', move)) {
    return 'npm-publish.yml';
  }

  return collectSteps(job)
    .flatMap((step) => {
      const run = findMember(step, 'run');

      return typeof run === 'string' ? collectRunCommands(run) : [];
    })
    .map((words) => findPublishCommand(words.map((word) => word.text)))
    .find((command) => command !== undefined);
}

const publishers = new Set(['npm', 'bun', 'pnpm', 'changeset']);

// A publisher starts the command, or follows npx, bunx or bun x. A word further on, as in
// `echo npm publish`, is text.
function findPublishCommand(words: readonly string[]): string | undefined {
  const command = toUnwrappedCommand(words);
  const runnerLength = countRunnerWords(command);
  const launched = runnerLength === 0 ? command : dropLeadingOptions(command.slice(runnerLength));
  const [publisher, ...rest] = launched;

  return publisher !== undefined &&
    publishers.has(publisher) &&
    rest.find((word) => !word.startsWith('-')) === 'publish'
    ? `${publisher} publish`
    : undefined;
}

function countRunnerWords(command: readonly string[]): number {
  const [first, second] = command;

  if (first === 'npx' || first === 'bunx') {
    return 1;
  }

  return first === 'bun' && second === 'x' ? 2 : 0;
}

function dropLeadingOptions(words: readonly string[]): string[] {
  const index = words.findIndex((word) => !word.startsWith('-'));

  return index === -1 ? [] : words.slice(index);
}
