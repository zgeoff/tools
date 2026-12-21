import type { ProgramResult, RunProgram } from '../program/run-program.ts';

export interface LintCommitMessageOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly commitlint: string;
  readonly config: string;
  readonly runProgram: RunProgram;
}

// Returns one line per problem, such as `subject may not be empty [subject-empty]`. --config
// replaces any commitlint config the repo keeps, so every repo lints with the same rules. Throws
// when commitlint cannot run.
export function lintCommitMessage(
  options: Readonly<LintCommitMessageOptions>,
  message: string,
): string[] {
  const result = options.runProgram(
    [options.commitlint, '--config', options.config, '--color=false'],
    { cwd: options.cwd, env: options.env, stdin: message },
  );

  return parseCommitlintOutput(result);
}

function parseCommitlintOutput(result: ProgramResult): string[] {
  // The default formatter: `✖   subject may not be empty [subject-empty]`. The summary line,
  // `✖   found 1 problems, 0 warnings`, ends with no rule name.
  const problemLine = /^✖\s+(?<message>.+ \[[\w-]+\])$/u;

  // commitlint exits 1 when it reports a problem, and with other codes when it cannot run, such as
  // 9 for a config with no rules.
  if (result.exitCode !== null && result.exitCode > 1) {
    throw new Error(`commitlint failed: ${result.stderr.trim() || result.stdout.trim()}`);
  }

  const problems = result.stdout.split('\n').flatMap((line) => {
    const message = problemLine.exec(line)?.groups?.['message'];

    return message === undefined ? [] : [message];
  });

  // An exit of 1 with no problem it could read is a crash, such as a config it cannot load.
  if (result.exitCode === 1 && problems.length === 0) {
    throw new Error(`commitlint failed: ${result.stderr.trim()}`);
  }

  return problems;
}
