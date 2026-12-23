import { collectFileChanges } from '../git/collect-file-changes.ts';
import type { FileChange } from '../git/collect-file-changes.ts';
import { collectRange } from '../git/collect-range.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import type { FakeState, StoredCommit } from '../state/types.ts';
import type { PullRecord } from '../types.ts';
import { collectPullCommits } from './collect-pull-commits.ts';

export interface PullChanges {
  readonly commits: readonly StoredCommit[];
  readonly files: readonly FileChange[];
}

// The commits the head adds to the base, and what they change since the two parted. A patch the
// seed gave stands in place of the worked-out one.
export function collectPullChanges(state: FakeState, pull: PullRecord): PullChanges {
  const commits = collectPullCommits(state, pull);
  const range = collectRange(commits, pull.baseSHA, pull.headSHA);
  const getFiles = (sha: string) => collectTreeFiles(state, commits.get(sha)?.tree ?? '');

  const files = collectFileChanges(
    state,
    getFiles(range.mergeBase ?? ''),
    getFiles(pull.headSHA),
  ).map((change) => {
    const patch = pull.patches[change.path];

    return patch === undefined ? change : Object.assign(change, { patch });
  });

  return { commits: range.ahead, files };
}
