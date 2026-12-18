import { lintCommitMessage } from '../commits/lint-commit-message.ts';
import { readCommitlintPath } from '../commits/read-commitlint-path.ts';
import type { ProgramOptions, RunProgram } from '../program/run-program.ts';
import { buildSquashLengthError, buildSquashSuffix } from './build-squash-length-error.ts';

export type PrTitleVerdict =
  | { readonly kind: 'checked'; readonly errors: readonly string[] }
  | { readonly kind: 'skipped'; readonly reason: string };

// Lints the title as a commit message, since a squash merge makes the title the commit subject. With
// no length error, commitlint reads the title again with the squash suffix, so its rules decide
// which subjects, such as a revert, have no length limit.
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

  const lintOptions = {
    cwd: options.cwd,
    env: options.env,
    commitlint,
    config: Bun.resolveSync('@zgeoff/commitlint-config', import.meta.dir),
    runProgram: options.runProgram,
  };

  const errors = lintCommitMessage(lintOptions, title);

  if (errors.some((error) => isLengthError(error))) {
    return { kind: 'checked', errors };
  }

  const suffixed = lintCommitMessage(lintOptions, `${title}${buildSquashSuffix(prNumber)}`);

  return {
    kind: 'checked',
    errors: suffixed.some((error) => isLengthError(error))
      ? [...errors, buildSquashLengthError(title.length, prNumber)]
      : errors,
  };
}

function isLengthError(error: string): boolean {
  return error.endsWith('[header-max-length]');
}
