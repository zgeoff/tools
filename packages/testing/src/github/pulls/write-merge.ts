import { buildMergedFiles } from '../git/build-merged-files.ts';
import { collectRange } from '../git/collect-range.ts';
import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { writeCommit } from '../git/write-commit.ts';
import { writeTree } from '../git/write-tree.ts';
import { buildKey } from '../state/build-key.ts';
import type { FakeState, StoredCommit, TreeEntry } from '../state/types.ts';
import type { PullRecord } from '../types.ts';
import { collectPullCommits } from './collect-pull-commits.ts';
import { writePull } from './write-pull.ts';

export interface Merge {
  readonly method: 'merge' | 'squash' | 'rebase';
  readonly title: string | undefined;
  readonly message: string | undefined;

  // Who merges.
  readonly login: string;
}

// Merges an open pull request that can be merged: writes the commits, closes it and moves the base
// branch. Returns the base branch's new head.
export function writeMerge(state: FakeState, pull: PullRecord, merge: Merge): string {
  const stored = state.pulls.get(buildKey(pull.repo, pull.number));
  const branch = state.branches.get(buildKey(pull.repo, pull.base));

  if (stored === undefined || branch === undefined) {
    throw new Error(`${pull.repo} #${pull.number} has no base branch to merge into`);
  }

  // A fork's commits join the base repo, where the merge can reach them.
  const commits = new Map(collectPullCommits(state, pull));

  state.commits.set(pull.repo, commits);

  const sha = writeMergeCommits(state, commits, { ...merge, pull, base: branch.sha });

  writePull(state, stored, { merged: true, mergeCommitSHA: sha, mergedBy: merge.login });

  state.branches.set(buildKey(pull.repo, pull.base), { ...branch, sha });

  return sha;
}

interface MergeCommits extends Merge {
  readonly pull: PullRecord;
  readonly base: string;
}

function writeMergeCommits(
  state: FakeState,
  commits: ReadonlyMap<string, StoredCommit>,
  merge: MergeCommits,
): string {
  const pull = merge.pull;
  const base = merge.base;
  const method = merge.method;
  const range = collectRange(commits, base, pull.headSHA);
  const getFiles = (sha: string) => collectTreeFiles(state, commits.get(sha)?.tree ?? '');

  if (method === 'rebase') {
    let head = base;
    let files = getFiles(base);

    // A rebase replays each commit but the merges, on top of the one before.
    for (const commit of range.ahead.filter((candidate) => candidate.parents.length < 2)) {
      files = applyChanges(getFiles(commit.parents[0] ?? ''), files, getFiles(commit.sha));

      head = writeCommit(state, pull.repo, {
        ...commit,
        sha: undefined,
        verified: false,
        parents: [head],
        tree: writeTree(state, files),
      }).sha;
    }

    return head;
  }

  const files = applyChanges(
    getFiles(range.mergeBase ?? ''),
    getFiles(base),
    getFiles(pull.headSHA),
  );

  const [owner = ''] = pull.headRepo.split('/');

  const defaults =
    method === 'squash'
      ? { title: `${pull.title} (#${pull.number})`, message: '' }
      : {
          title: `Merge pull request #${pull.number} from ${owner}/${pull.head}`,
          message: pull.title,
        };

  const title = merge.title ?? defaults.title;
  const message = merge.message ?? defaults.message;

  return writeCommit(state, pull.repo, {
    message: message === '' ? title : `${title}\n\n${message}`,
    tree: writeTree(state, files),
    parents: method === 'squash' ? [base] : [base, pull.headSHA],
    authorLogin: method === 'squash' ? pull.user : merge.login,
    verified: true,
  }).sha;
}

// The change from one set of files to another, on top of ours. Theirs wins a conflict, which only a
// pull request seeded as mergeable can hold.
function applyChanges(
  from: ReadonlyMap<string, TreeEntry>,
  ours: ReadonlyMap<string, TreeEntry>,
  theirs: ReadonlyMap<string, TreeEntry>,
): Map<string, TreeEntry> {
  const merged = buildMergedFiles(from, ours, theirs);
  const files = merged.files;

  for (const path of merged.conflicts) {
    const entry = theirs.get(path);

    if (entry === undefined) {
      files.delete(path);
    } else {
      files.set(path, entry);
    }
  }

  return files;
}
