import { collectRunCommands } from '../collect-run-commands.ts';
import { collectSteps } from '../collect-steps.ts';
import { findMember } from '../find-member.ts';
import { toUnwrappedCommand } from '../to-unwrapped-command.ts';
import type { Job } from '../types.ts';

const buildPushActionPattern = /^docker\/build-push-action(?:@|$)/u;

// What the job runs to build an image or a binary that ships, in a step of the workflow itself.
// A build inside a test script is out of sight, which is where a PR job may keep one.
export function findImageBuild(job: Job): string | undefined {
  for (const step of collectSteps(job)) {
    const action = findMember(step, 'uses');
    const run = findMember(step, 'run');

    if (typeof action === 'string' && buildPushActionPattern.test(action)) {
      return 'docker/build-push-action';
    }

    const command =
      typeof run === 'string'
        ? collectRunCommands(run)
            .map((words) =>
              findBuildCommandName(toUnwrappedCommand(words.map((word) => word.text))),
            )
            .find((name) => name !== undefined)
        : undefined;

    if (command !== undefined) {
      return command;
    }
  }

  return undefined;
}

function findBuildCommandName(words: readonly string[]): string | undefined {
  const [first, second, third] = words;

  if (first === 'docker' && second === 'build') {
    return 'docker build';
  }

  if (first === 'docker' && second === 'buildx' && third === 'build') {
    return 'docker buildx build';
  }

  if (first === 'docker' && second === 'compose' && third === 'build') {
    return 'docker compose build';
  }

  if (first === 'docker-compose' && second === 'build') {
    return 'docker-compose build';
  }

  return first === 'bun' && second === 'build' && words.includes('--compile')
    ? 'bun build --compile'
    : undefined;
}
