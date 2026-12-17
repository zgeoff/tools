import type { ProgramOptions, RunProgram } from '../program/run-program.ts';

// Runs git and returns its stdout. Throws with git's message when it fails.
export function runGit(
  options: Readonly<ProgramOptions & { readonly runProgram: RunProgram }>,
  args: readonly string[],
): string {
  const result = options.runProgram(['git', ...args], { cwd: options.cwd, env: options.env });

  if (result.exitCode !== 0) {
    throw new Error(`git ${args[0]} failed: ${result.stderr.trim()}`);
  }

  return result.stdout;
}
