import { buildMergedFiles } from '../git/build-merged-files.ts';
import { collectRange } from '../git/collect-range.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { buildKey } from '../state/build-key.ts';
import type { FakeState, StoredPull } from '../state/types.ts';
import type { PullRecord } from '../types.ts';
import { collectPullCommits } from './collect-pull-commits.ts';

// The pull request as GitHub sees it now: its head and base follow their branches while it is open.
export function readPull(state: FakeState, stored: StoredPull): PullRecord {
  const isOpen = stored.state === 'open';
  const headBranch = state.branches.get(buildKey(stored.headRepo, stored.head));
  const headSHA = isOpen ? (headBranch?.sha ?? stored.headSHA) : stored.headSHA;
  const baseBranch = state.branches.get(buildKey(stored.repo, stored.base));
  const baseSHA = stored.baseSHA ?? baseBranch?.sha ?? '';
  const openBase = isOpen ? baseBranch?.sha : undefined;

  return {
    ...stored,
    headSHA,
    baseSHA,
    mergeable:
      stored.mergeable === undefined
        ? pickMergeable(state, stored, openBase, headSHA)
        : stored.mergeable,
  };
}

// null for a closed pull request and a missing base, as GitHub answers when it has not worked it out.
function pickMergeable(
  state: FakeState,
  stored: StoredPull,
  base: string | undefined,
  head: string,
): boolean | null {
  if (base === undefined) {
    return null;
  }

  const commits = collectPullCommits(state, stored);
  const mergeBase = collectRange(commits, base, head).mergeBase;

  if (mergeBase === null) {
    return false;
  }

  const getFiles = (sha: string) => collectTreeFiles(state, commits.get(sha)?.tree ?? '');

  return (
    buildMergedFiles(getFiles(mergeBase), getFiles(base), getFiles(head)).conflicts.length === 0
  );
}
