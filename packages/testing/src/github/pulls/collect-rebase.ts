import { buildMergedFiles } from '../git/build-merged-files.ts';
import { collectRange } from '../git/collect-range.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import type { FakeState, StoredCommit, TreeEntry } from '../state/types.ts';

interface RebaseStep {
  readonly commit: StoredCommit;
  readonly files: ReadonlyMap<string, TreeEntry>;
}

export interface Rebase {
  // Each commit to replay, parents first, with the files it leaves on the new base.
  readonly steps: readonly RebaseStep[];

  // False when a replayed commit conflicts, or the last one leaves other files than a merge would.
  readonly isClean: boolean;
}

// A rebase replays each commit but the merges, on top of the one before.
export function collectRebase(
  state: FakeState,
  commits: ReadonlyMap<string, StoredCommit>,
  base: string,
  head: string,
): Rebase {
  const range = collectRange(commits, base, head);
  const getFiles = (sha: string) => collectTreeFiles(state, commits.get(sha)?.tree ?? '');
  const steps: RebaseStep[] = [];
  let files = getFiles(base);
  let isClean = true;

  for (const commit of range.ahead.filter((candidate) => candidate.parents.length < 2)) {
    const replayed = buildMergedFiles(
      getFiles(commit.parents[0] ?? ''),
      files,
      getFiles(commit.sha),
    );

    files = replayed.files;
    isClean &&= replayed.conflicts.length === 0;

    steps.push({ commit, files });
  }

  const merged = buildMergedFiles(getFiles(range.mergeBase ?? ''), getFiles(base), getFiles(head));

  return { steps, isClean: isClean && isSameFiles(files, merged.files) };
}

function isSameFiles(
  left: ReadonlyMap<string, TreeEntry>,
  right: ReadonlyMap<string, TreeEntry>,
): boolean {
  return (
    left.size === right.size &&
    [...left].every(
      ([path, entry]) => right.get(path)?.sha === entry.sha && right.get(path)?.mode === entry.mode,
    )
  );
}
