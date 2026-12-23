import { buildCommit } from '../git/build-commit.ts';
import { toTreeFiles } from '../git/to-tree-files.ts';
import { writeChangedTree } from '../git/write-changed-tree.ts';
import { writeCommit } from '../git/write-commit.ts';
import type { FakeState, StoredCommit } from '../state/types.ts';
import type { CommitRecord, CommitSeed, FakeGitHubRecords } from '../types.ts';
import { createRecords } from './create-records.ts';
import { createUser } from './create-user.ts';

export function createCommitRecords(state: FakeState): FakeGitHubRecords['commits'] {
  const toRecord = (repo: string, commit: StoredCommit): CommitRecord => ({
    repo,
    ...commit,
    files: toTreeFiles(state, commit.tree),
  });

  // Writes the commit of the seed, under the given sha when there is one.
  const writeSeed = (input: CommitSeed): CommitRecord => {
    if (!state.repos.has(input.repo)) {
      throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
    }

    const parents = input.parents ?? [];
    const first = state.commits.get(input.repo)?.get(parents[0] ?? '');
    const unknown = parents.find((sha) => state.commits.get(input.repo)?.has(sha) !== true);

    if (unknown !== undefined) {
      throw new Error(`${input.repo} has no commit ${unknown} to be a parent`);
    }

    const commit = {
      ...input,
      parents,
      message: input.message ?? 'change',
      tree: writeChangedTree(state, first?.tree ?? null, input.files ?? {}),
    };

    const sha = buildCommit(commit).sha;

    if (state.commits.get(input.repo)?.has(sha) === true) {
      throw new Error(`a commit with the sha ${sha} exists already in ${input.repo}`);
    }

    if (input.authorLogin !== undefined && input.authorLogin !== null) {
      createUser(state, input.authorLogin);
    }

    const stored = writeCommit(state, input.repo, commit);

    return toRecord(input.repo, stored);
  };

  return createRecords({
    label: 'commit',
    readAll: () =>
      [...state.commits].flatMap(([repo, commits]) =>
        [...commits.values()].map((commit) => toRecord(repo, commit)),
      ),
    read: (key) => {
      const commit = state.commits.get(key.repo)?.get(key.sha);

      return commit === undefined ? undefined : toRecord(key.repo, commit);
    },
    add: writeSeed,

    // The commit keeps its sha, so what points at it still does. Changed files are applied on top
    // of the files it has.
    change: (current, changes) =>
      toRecord(
        current.repo,
        writeCommit(state, current.repo, {
          ...current,
          parents: changes.parents ?? current.parents,
          message: changes.message ?? current.message,
          authorLogin:
            changes.authorLogin === undefined ? current.authorLogin : changes.authorLogin,
          verified: changes.verified ?? current.verified,
          author: { ...current.author, ...changes.author },
          committer: { ...current.committer, ...changes.committer },
          tree: writeChangedTree(state, current.tree, changes.files ?? {}),
        }),
      ),
  });
}
