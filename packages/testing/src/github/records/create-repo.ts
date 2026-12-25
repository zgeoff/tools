import type { TreeFiles } from '../../fs/types.ts';
import { writeChangedTree } from '../git/write-changed-tree.ts';
import { writeCommit } from '../git/write-commit.ts';
import { buildKey } from '../state/build-key.ts';
import { createID } from '../state/create-id.ts';
import type { FakeState } from '../state/types.ts';
import type { RepoRecord, RepoSeed } from '../types.ts';
import { addRecord } from './add-record.ts';
import { createUser } from './create-user.ts';
import { requireFreeBranchName } from './require-free-branch-name.ts';

export function createRepo(state: FakeState, input: RepoSeed): RepoRecord {
  const [owner = '', name = ''] = input.fullName.split('/');

  if (owner === '' || name === '') {
    throw new Error(`a repo's fullName is owner/name, and this one is ${input.fullName}`);
  }

  // A client names a repo to GraphQL by a node id made from this one.
  if ([...state.repos.values()].some((repo) => repo.id === input.id)) {
    throw new Error(`a repo has the id ${input.id} already`);
  }

  createUser(state, owner);

  const { files, ...fields } = input;

  const repo = addRecord(
    state.repos,
    input.fullName,
    {
      private: false,
      defaultBranch: 'main',
      description: null,
      archived: false,
      parent: null,
      ...fields,
      id: createID(state, 'repo', input.id),
    },
    'repo',
  );

  if (repo.parent !== null) {
    writeForkHistory(state, repo.parent, repo.fullName);
  }

  if (files !== undefined) {
    writeBranchCommit(state, {
      repo: repo.fullName,
      branch: repo.defaultBranch,
      files,
      message: 'init',
    });
  }

  return repo;
}

export interface BranchChange {
  readonly repo: string;
  readonly branch: string;
  readonly files: TreeFiles;
  readonly sha?: string | undefined;
  readonly message: string;
}

// Commits the files on the branch, creating it from nothing when it is missing, and returns the
// new head.
export function writeBranchCommit(state: FakeState, change: BranchChange): string {
  const repo = change.repo;
  const branch = change.branch;
  const key = buildKey(repo, branch);
  const current = state.branches.get(key);
  const parent = state.commits.get(repo)?.get(current?.sha ?? '');

  if (current === undefined) {
    requireFreeBranchName(state, { repo, name: branch });
  }

  if (change.sha !== undefined && state.commits.get(repo)?.has(change.sha) === true) {
    throw new Error(`a commit with the sha ${change.sha} exists already in ${repo}`);
  }

  const commit = writeCommit(state, repo, {
    sha: change.sha,
    tree: writeChangedTree(state, parent?.tree ?? null, change.files),
    parents: current === undefined ? [] : [current.sha],
    message: change.message,
  });

  state.branches.set(key, { requiredChecks: [], ...current, repo, name: branch, sha: commit.sha });

  return commit.sha;
}

// A fork starts with its parent's commits, branches and tags.
function writeForkHistory(state: FakeState, parent: string, fork: string): void {
  state.commits.set(fork, new Map(state.commits.get(parent)));

  for (const branch of [...state.branches.values()].filter((value) => value.repo === parent)) {
    state.branches.set(buildKey(fork, branch.name), {
      repo: fork,
      name: branch.name,
      sha: branch.sha,
      requiredChecks: [],
    });
  }

  for (const tag of [...state.tags.values()].filter((value) => value.repo === parent)) {
    state.tags.set(buildKey(fork, tag.name), { repo: fork, name: tag.name, sha: tag.sha });
  }
}
