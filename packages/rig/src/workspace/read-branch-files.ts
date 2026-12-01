import type { SpawnOptions } from '../browser/process-runtime.ts';
import type { ReadCommandOutput } from '../command/read-command-output.ts';

export type BranchFiles =
  | { readonly kind: 'files'; readonly paths: readonly string[] }
  | { readonly kind: 'invalid'; readonly message: string };

export interface BranchFilesDeps {
  readonly readCommandOutput: ReadCommandOutput;
}

const baseRef = 'origin/main';

// Lists every path the branch touches against its merge base with origin/main: committed, staged,
// unstaged and untracked, with a deleted path and both sides of a rename, relative to the folder
// git runs in.
export async function readBranchFiles(
  folder: string,
  environment: SpawnOptions['environment'],
  deps: BranchFilesDeps,
): Promise<BranchFiles> {
  const readGit = (args: readonly string[]) =>
    deps.readCommandOutput(['git', ...args], { cwd: folder, environment });

  const ref = await readGit(['rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`]);

  if (ref.exitCode !== 0) {
    return {
      kind: 'invalid',
      message: `${baseRef} is missing, so the branch's changed files are unknown; run git fetch origin main, or name the changed files`,
    };
  }

  const base = await readGit(['merge-base', 'HEAD', baseRef]);

  if (base.exitCode !== 0) {
    return {
      kind: 'invalid',
      message: `HEAD shares no history with ${baseRef}, so the branch's changed files are unknown; run git fetch origin main, or name the changed files`,
    };
  }

  // -z prints each path as it is, where a newline list would quote a path with a byte past ASCII.
  const changed = await readGit([
    'diff',
    '--name-only',
    '-z',
    '--no-renames',
    '--relative',
    base.stdout.trim(),
  ]);

  const untracked = await readGit(['ls-files', '-z', '--others', '--exclude-standard']);

  if (changed.exitCode !== 0 || untracked.exitCode !== 0) {
    return { kind: 'invalid', message: "git could not list the branch's changed files" };
  }

  const paths = new Set(
    [...changed.stdout.split('\0'), ...untracked.stdout.split('\0')].filter((path) => path !== ''),
  );

  return { kind: 'files', paths: [...paths] };
}
