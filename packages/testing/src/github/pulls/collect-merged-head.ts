import { buildMergedFiles } from '../git/build-merged-files.ts';
import type { MergedFiles } from '../git/build-merged-files.ts';
import { collectRange } from '../git/collect-range.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import type { FakeState, StoredCommit } from '../state/types.ts';

// The merge of the head into the base from where they parted, or null for unrelated histories.
export function collectMergedHead(
  state: FakeState,
  commits: ReadonlyMap<string, StoredCommit>,
  base: string,
  head: string,
): MergedFiles | null {
  const mergeBase = collectRange(commits, base, head).mergeBase;

  if (mergeBase === null) {
    return null;
  }

  const getFiles = (sha: string) => collectTreeFiles(state, commits.get(sha)?.tree ?? '');

  return buildMergedFiles(getFiles(mergeBase), getFiles(base), getFiles(head));
}
