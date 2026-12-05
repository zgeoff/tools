import type { RunCommand } from '../ci/run-command.ts';
import { isReleaseTag } from './is-release-tag.ts';

export interface AgainstCommitRead {
  // `last-release` or `base`.
  readonly against: string;

  readonly baseSHA: string;

  readonly headSHA: string;

  readonly checkout: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;
}

export interface AgainstCommit {
  readonly sha: string;

  // Why this commit, in words for the step's log.
  readonly reason: string;
}

// For `base`, the merge base of the pull request, which ignores what landed on the base branch
// since the branch split. For `last-release`, the newest release tag reachable from the merge base,
// or the merge base when none is. Returns null for a value of `against` that names neither.
export async function readAgainstCommit(
  read: Readonly<AgainstCommitRead>,
): Promise<AgainstCommit | null> {
  if (read.against !== 'base' && read.against !== 'last-release') {
    return null;
  }

  const mergeBase = await readMergeBase(read);

  if (read.against === 'base') {
    return { sha: mergeBase, reason: 'the merge base of the pull request with its base branch' };
  }

  const tag = await readNearestReleaseTag(read, mergeBase);

  if (tag === null) {
    return {
      sha: mergeBase,
      reason:
        'the merge base of the pull request with its base branch, since no release tag is reachable from it',
    };
  }

  const resolved = await read.runCommand(['git', 'rev-parse', `${tag}^{commit}`], {
    cwd: read.checkout,
    env: read.env,
  });

  if (resolved.exitCode !== 0) {
    throw new Error(`git rev-parse ${tag} failed: ${resolved.stderr.trim()}`);
  }

  return { sha: resolved.stdout.trim(), reason: `the last release tag, ${tag}` };
}

async function readMergeBase(read: Readonly<AgainstCommitRead>): Promise<string> {
  const result = await read.runCommand(['git', 'merge-base', read.baseSHA, read.headSHA], {
    cwd: read.checkout,
    env: read.env,
  });

  if (result.exitCode !== 0) {
    throw new Error(`git merge-base failed: ${result.stderr.trim()}`);
  }

  return result.stdout.trim();
}

// The globs only narrow the search. A check of each tag found decides, since a glob can't end a name.
const releaseTagPatterns = ['v[0-9]*.[0-9]*.[0-9]*', '*-v[0-9]*.[0-9]*.[0-9]*'];

// The nearest release tag, found by asking git again with each tag that is not one
// excluded.
async function readNearestReleaseTag(
  read: Readonly<AgainstCommitRead>,
  fromSHA: string,
): Promise<string | null> {
  const rejected: string[] = [];

  for (;;) {
    const described = await read.runCommand(
      [
        'git',
        'describe',
        '--tags',
        '--abbrev=0',
        ...releaseTagPatterns.flatMap((pattern) => ['--match', pattern]),
        ...rejected.flatMap((tag) => ['--exclude', tag]),
        fromSHA,
      ],
      { cwd: read.checkout, env: read.env },
    );

    if (described.exitCode !== 0) {
      if (!/No (?:names found|tags can describe)/u.test(described.stderr)) {
        throw new Error(`git describe failed: ${described.stderr.trim()}`);
      }

      return null;
    }

    const tag = described.stdout.trim();

    if (isReleaseTag(tag)) {
      return tag;
    }

    rejected.push(tag);
  }
}
