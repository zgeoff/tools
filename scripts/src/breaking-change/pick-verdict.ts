import type { CommandResult } from '../ci/run-command.ts';
import { formatDiffExcerpt } from './format-diff-excerpt.ts';
import { isBreakingTitle } from './is-breaking-title.ts';

const diffLineCap = 300;

export interface VerdictInput {
  // The compare command's result in the checkout at the against commit.
  readonly before: Readonly<CommandResult>;

  // The compare command's result in the pull request's checkout.
  readonly head: Readonly<CommandResult>;

  readonly againstSHA: string;

  readonly title: string;

  // A unified diff of the two outputs.
  readonly diff: string;
}

export interface Verdict {
  readonly exitCode: number;
  readonly message: string;
}

export function pickVerdict(input: Readonly<VerdictInput>): Verdict {
  const failure = [
    { label: 'the pull request head', result: input.head },
    { label: `the commit ${input.againstSHA}`, result: input.before },
  ].find((candidate) => candidate.result.exitCode !== 0);

  if (failure !== undefined) {
    return {
      exitCode: 1,
      message: `::error::the compare command exited with ${failure.result.exitCode} at ${failure.label}\n${failure.result.stderr}`,
    };
  }

  if (input.head.stdout === input.before.stdout) {
    return { exitCode: 0, message: 'the API is the same, so the title needs no breaking marker\n' };
  }

  const excerpt = formatDiffExcerpt(input.diff, diffLineCap);

  if (isBreakingTitle(input.title)) {
    return {
      exitCode: 0,
      message: `${excerpt}the API changed and the title marks a breaking change\n`,
    };
  }

  if (isAdditionsOnly(input.diff)) {
    return {
      exitCode: 0,
      message: `${excerpt}the API only grew, so the title needs no breaking marker\n`,
    };
  }

  return {
    exitCode: 1,
    message: `${excerpt}::error::the API changed, so mark the pull request title as breaking, such as \`feat(api)!: …\`\n`,
  };
}

// True when the diff adds lines and removes or changes none. A diff with no added line, such as an
// empty one, is not trusted to be additions.
function isAdditionsOnly(diff: string): boolean {
  const lines = diff.split('\n');
  const body = lines[0] === '--- against' ? lines.slice(2) : lines;

  return body.some((line) => line.startsWith('+')) && !body.some((line) => line.startsWith('-'));
}
