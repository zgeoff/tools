import type { RunProgram } from '../program/run-program.ts';

export interface ReadBranchBaseOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
}

export function readBranchBase(options: Readonly<ReadBranchBaseOptions>): string {
  const target = readPullRequestBase(options) ?? readDefaultBranch(options);
  const base = runGit(options, ['merge-base', 'HEAD', target]);

  if (base.exitCode !== 0) {
    throw new Error(
      `cannot find the base of this branch: no merge base between HEAD and ${target} (is the remote fetched?)`,
    );
  }

  return base.stdout.trim();
}

// In CI on a pull request, GitHub names the branch the pull request targets, which can be a
// long-lived branch other than the default one.
function readPullRequestBase(options: Readonly<ReadBranchBaseOptions>): string | null {
  const name = options.env['GITHUB_BASE_REF'];

  if (name === undefined || name === '') {
    return null;
  }

  const ref = `origin/${name}`;
  const found = runGit(options, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);

  return found.exitCode === 0 ? ref : null;
}

export function readDefaultBranch(options: Readonly<ReadBranchBaseOptions>): string {
  const head = runGit(options, ['rev-parse', '--abbrev-ref', 'origin/HEAD']);

  // A clone made before origin/HEAD existed, and a CI checkout, have no symbolic ref.
  return head.exitCode === 0 ? head.stdout.trim() : 'origin/main';
}

function runGit(options: Readonly<ReadBranchBaseOptions>, args: readonly string[]) {
  return options.runProgram(['git', ...args], { cwd: options.cwd, env: options.env });
}
