import { lintCommitMessage } from '../commits/lint-commit-message.ts';
import { readCommitlintPath } from '../commits/read-commitlint-path.ts';
import type { ProgramOptions, RunProgram } from '../program/run-program.ts';
import { collectTitleLengthErrors } from './collect-title-length-errors.ts';

export type PrTitleVerdict =
  | { readonly kind: 'checked'; readonly errors: readonly string[] }
  | { readonly kind: 'skipped'; readonly reason: string };

// Lints the title as a commit message, since a squash merge makes the title the commit subject.
// commitlint reads the plain title, so its full-stop rule still sees the end; the squash subject's
// length is a separate check.
export function readPrTitleErrors(
  title: string,
  prNumber: number | undefined,
  options: Readonly<ProgramOptions & { readonly runProgram: RunProgram }>,
): PrTitleVerdict {
  const commitlint = readCommitlintPath(options.cwd, options.env);

  if (commitlint === null) {
    return {
      kind: 'skipped',
      reason:
        'the repo does not install commitlint; add @commitlint/cli as a devDependency to run it',
    };
  }

  return {
    kind: 'checked',
    errors: [
      ...lintCommitMessage(
        {
          cwd: options.cwd,
          env: options.env,
          commitlint,
          config: Bun.resolveSync('@zgeoff/commitlint-config', import.meta.dir),
          runProgram: options.runProgram,
        },
        title,
      ),
      ...collectTitleLengthErrors(title, prNumber),
    ],
  };
}
