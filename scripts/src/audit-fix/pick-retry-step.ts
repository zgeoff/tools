import type { CommandResult } from '../ci/run-command.ts';
import { parseReleaseAgeBlocks } from './parse-release-age-blocks.ts';
import type { ReleaseAgeBlock } from './types.ts';

type RetryStep =
  | { readonly kind: 'done' }
  | { readonly kind: 'exclude'; readonly blocks: readonly ReleaseAgeBlock[] }
  | { readonly kind: 'repeated'; readonly block: ReleaseAgeBlock };

// A run with no gate block is done, whether it passed or failed for another reason; a block of a
// package an earlier round excluded means the exclude did not lift the gate.
export function pickRetryStep(run: CommandResult, excludedNames: readonly string[]): RetryStep {
  const blocks = run.exitCode === 0 ? [] : parseReleaseAgeBlocks(run.stderr);

  if (blocks.length === 0) {
    return { kind: 'done' };
  }

  const repeated = blocks.find((block) => excludedNames.includes(block.name));

  if (repeated !== undefined) {
    return { kind: 'repeated', block: repeated };
  }

  return { kind: 'exclude', blocks };
}
