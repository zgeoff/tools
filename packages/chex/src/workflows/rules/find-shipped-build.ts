import { collectRunCommands } from '../collect-run-commands.ts';
import { collectSteps } from '../collect-steps.ts';
import { findMember } from '../find-member.ts';
import { toUnwrappedCommand } from '../to-unwrapped-command.ts';
import type { Job } from '../types.ts';
import { findImageBuild } from './find-image-build.ts';

// What the job runs to build an image or a binary that ships. Beyond an image, a compiled binary
// of Go, Rust or Deno counts, which a PR job may build too and so is no fault there.
export function findShippedBuild(job: Job): string | undefined {
  return (
    findImageBuild(job) ??
    collectSteps(job)
      .flatMap((step) => {
        const run = findMember(step, 'run');

        return typeof run === 'string' ? collectRunCommands(run) : [];
      })
      .map((words) => findBinaryBuildName(toUnwrappedCommand(words.map((word) => word.text))))
      .find((name) => name !== undefined)
  );
}

function findBinaryBuildName(words: readonly string[]): string | undefined {
  const [first, second] = words;

  if (first === 'cargo' && second === 'build' && words.includes('--release')) {
    return 'cargo build --release';
  }

  if (first === 'go' && second === 'build' && words.includes('-o')) {
    return 'go build -o';
  }

  return first === 'deno' && second === 'compile' ? 'deno compile' : undefined;
}
