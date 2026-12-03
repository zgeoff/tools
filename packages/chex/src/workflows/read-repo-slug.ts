import type { ProgramOptions, RunProgram } from '../program/run-program.ts';
import { parseRepoSlug } from './parse-repo-slug.ts';

// The `owner/name` of the origin remote, or undefined when the repo has no origin on GitHub.
export function readRepoSlug(
  runProgram: RunProgram,
  options: Readonly<ProgramOptions>,
): string | undefined {
  const result = runProgram(['git', 'remote', 'get-url', 'origin'], options);

  return result.exitCode === 0 ? parseRepoSlug(result.stdout) : undefined;
}
