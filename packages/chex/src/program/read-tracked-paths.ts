import { runProgram } from './run-program.ts';

// Every path git tracks in the folder, relative to it
export function readTrackedPaths(
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string[]> {
  const listing = runProgram(['git', 'ls-files', '-z'], { cwd, env });

  if (listing.exitCode !== 0) {
    return Promise.reject(new Error(`git ls-files failed: ${listing.stderr.trim()}`));
  }

  return Promise.resolve(listing.stdout.split('\0').filter((path) => path !== ''));
}
