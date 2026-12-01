import type { SpawnOptions } from '../browser/process-runtime.ts';
import type { ReadCommandOutput } from '../command/read-command-output.ts';

export type BranchFiles =
  | { readonly kind: 'files'; readonly paths: readonly string[] }
  | { readonly kind: 'invalid'; readonly message: string };

export interface BranchFilesDeps {
  readonly readCommandOutput: ReadCommandOutput;
}

// The full name, because git resolves a tag or a local branch named origin/main first.
const baseRef = 'refs/remotes/origin/main';

const fetchCommand =
  'git fetch origin main:refs/remotes/origin/main, adding --unshallow in a shallow clone';

// A hook exports these, and they point git at the repo root, so a diff from a package folder would
// list the paths of the whole repo. GIT_INDEX_FILE stays, because it holds the staged changes.
const repoVariables = new Set(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_PREFIX']);

// Lists every path the branch touches against its merge base with origin/main: committed, staged,
// unstaged and untracked, with a deleted path and both sides of a rename, relative to the folder
// git runs in.
export async function readBranchFiles(
  folder: string,
  environment: SpawnOptions['environment'],
  deps: BranchFilesDeps,
): Promise<BranchFiles> {
  const gitEnvironment = Object.fromEntries(
    Object.entries(environment).filter(([name]) => !repoVariables.has(name)),
  );

  const readGit = (args: readonly string[]) =>
    deps.readCommandOutput(['git', ...args], { cwd: folder, environment: gitEnvironment });

  const ref = await readGit(['rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`]);

  if (ref.exitCode !== 0) {
    return {
      kind: 'invalid',
      message: `origin/main is missing, so the branch's changed files are unknown; run ${fetchCommand}, or name the changed files`,
    };
  }

  const base = await readGit(['merge-base', 'HEAD', baseRef]);

  if (base.exitCode !== 0) {
    return {
      kind: 'invalid',
      message: `HEAD shares no history with origin/main, so the branch's changed files are unknown; run ${fetchCommand}, or name the changed files`,
    };
  }

  // Each diff covers one step, so a file that a later step puts back still counts. -z prints each
  // path as it is, where a newline list would quote a path with a byte past ASCII.
  const diffArgs = ['diff', '--name-only', '-z', '--no-renames', '--relative'];

  const listings = await Promise.all([
    readGit([...diffArgs, base.stdout.trim(), 'HEAD']),
    readGit([...diffArgs, '--cached']),
    readGit(diffArgs),
    readGit(['ls-files', '-z', '--others', '--exclude-standard']),
  ]);

  if (listings.some((listing) => listing.exitCode !== 0)) {
    return { kind: 'invalid', message: "git could not list the branch's changed files" };
  }

  const paths = new Set(
    listings.flatMap((listing) => listing.stdout.split('\0')).filter((path) => path !== ''),
  );

  return { kind: 'files', paths: [...paths] };
}
