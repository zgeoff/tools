import { readDefaultBranch } from '../branch/read-branch-base.ts';
import type { PrRange, PrRangeOptions } from './read-pr-range.ts';
import { runGit } from './run-git.ts';

// The range a new PR will hold: the remote base to the pushed head. The head is --head or the
// current branch. Throws when git cannot give a range.
export function readCreateRange(options: Readonly<PrRangeOptions>): PrRange {
  const head = options.flags.head ?? readCurrentBranch(options);

  if (head.includes(':')) {
    throw new Error(`the head ${head} is on another repo, so its commits are not in this checkout`);
  }

  const base =
    options.flags.base ??
    readMergeBase(options, head) ??
    readDefaultBranch(options).replace(/^origin\//u, '');

  runBranchFetch(options, base);

  const notices: string[] = [];
  const local = readRef(options, `refs/heads/${head}`);

  const pushed = probeBranchFetch(options, head)
    ? readRef(options, `refs/remotes/origin/${head}`)
    : undefined;

  if (pushed === undefined && local === undefined) {
    throw new Error(`cannot find the branch ${head}, locally or on origin`);
  }

  if (pushed !== undefined && local !== undefined && local !== pushed) {
    const ahead = runGit(options, ['rev-list', '--count', `${pushed}..${local}`]).trim();

    if (ahead !== '0') {
      notices.push(
        `${head} has ${ahead} commit${ahead === '1' ? '' : 's'} that origin lacks, and the checks do not see them; push first when the PR must hold them`,
      );
    }
  }

  return { base: `origin/${base}`, head: pushed ?? local ?? head, notices };
}

function readCurrentBranch(options: Readonly<PrRangeOptions>): string {
  const branch = runGit(options, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();

  if (branch === 'HEAD') {
    throw new Error('HEAD is detached, so pass --head with the branch');
  }

  return branch;
}

// gh opens the PR against the branch that `branch.<head>.gh-merge-base` names, ahead of the
// default branch, when no --base is given.
function readMergeBase(options: Readonly<PrRangeOptions>, head: string): string | undefined {
  const result = options.runProgram(['git', 'config', '--get', `branch.${head}.gh-merge-base`], {
    cwd: options.cwd,
    env: options.env,
  });

  const value = result.exitCode === 0 ? result.stdout.trim() : '';

  return value === '' ? undefined : value;
}

function runBranchFetch(options: Readonly<PrRangeOptions>, branch: string): void {
  runGit(options, [
    'fetch',
    '--quiet',
    'origin',
    `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
  ]);
}

function readRef(options: Readonly<PrRangeOptions>, ref: string): string | undefined {
  const result = options.runProgram(['git', 'rev-parse', '--verify', '--quiet', ref], {
    cwd: options.cwd,
    env: options.env,
  });

  return result.exitCode === 0 ? result.stdout.trim() : undefined;
}

// A head that origin lacks is not an error: gh pushes it when it opens the PR. Any other failure,
// such as a network error, leaves unknown whether origin has the branch, so it throws.
function probeBranchFetch(options: Readonly<PrRangeOptions>, branch: string): boolean {
  const result = options.runProgram(
    ['git', 'fetch', '--quiet', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`],
    { cwd: options.cwd, env: options.env },
  );

  if (result.exitCode === 0) {
    return true;
  }

  if (result.stderr.includes("couldn't find remote ref")) {
    return false;
  }

  throw new Error(`git fetch failed: ${result.stderr.trim()}`);
}
