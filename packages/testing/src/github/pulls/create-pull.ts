import { createRepo, writeBranchCommit } from '../records/create-repo.ts';
import { createUser } from '../records/create-user.ts';
import { requireFreeBranchName } from '../records/require-free-branch-name.ts';
import { buildKey } from '../state/build-key.ts';
import { createID } from '../state/create-id.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
import { toOptionalTimestamp } from '../state/to-optional-timestamp.ts';
import { toTimestamp } from '../state/to-timestamp.ts';
import type { FakeState, StoredPull } from '../state/types.ts';
import type { PullRecord, PullSeed, RepoRecord } from '../types.ts';
import { readPull } from './read-pull.ts';

export function createPull(state: FakeState, input: PullSeed): PullRecord {
  const repo = state.repos.get(input.repo);

  if (repo === undefined) {
    throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
  }

  if (input.number !== undefined && state.pulls.has(buildKey(repo.fullName, input.number))) {
    throw new Error(`${repo.fullName} has a pull request ${input.number} already`);
  }

  if (input.number !== undefined && state.issues.has(buildKey(repo.fullName, input.number))) {
    throw new Error(`${repo.fullName} has an issue ${input.number} already`);
  }

  // A client names a pull request to GraphQL by a node id made from this one.
  if ([...state.pulls.values()].some((pull) => pull.id === input.id)) {
    throw new Error(`a pull request has the id ${input.id} already`);
  }

  // Issues and pull requests of a repo share one sequence.
  const number = createID(state, `number:${repo.fullName}`, input.number);
  const head = input.head ?? `change-${number}`;
  const base = input.base ?? repo.defaultBranch;
  const headRepo = input.headRepo ?? repo.fullName;

  const needsCommit =
    input.headSHA !== undefined ||
    (input.head === undefined && !state.branches.has(buildKey(headRepo, head)));

  const files = input.files ?? (needsCommit ? {} : undefined);
  const headSHA = writeHead(state, repo, { headRepo, head, base, files, sha: input.headSHA });
  const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));
  const user = createUser(state, input.user ?? repo.fullName.split('/')[0] ?? '').login;
  const isMerged = input.merged ?? false;
  const isClosed = isMerged || input.state === 'closed';
  const { files: _files, ...fields } = input;

  const stored: StoredPull = {
    title: head,
    body: null,
    draft: false,
    mergeCommitSHA: null,
    mergedBy: null,
    labels: [],
    maintainerCanModify: false,
    autoMerge: null,
    patches: {},
    ...fields,
    repo: repo.fullName,
    number,
    id: createID(state, 'pull', input.id),
    head,
    headRepo,
    headSHA,
    base,

    // A closed pull request keeps the base it had when it closed.
    baseSHA:
      input.baseSHA ??
      (isClosed ? (state.branches.get(buildKey(repo.fullName, base))?.sha ?? null) : null),
    mergeable: input.mergeable,
    user,
    createdAt,
    updatedAt: toTimestamp(input.updatedAt ?? createdAt),
    state: isClosed ? 'closed' : 'open',
    merged: isMerged,
    mergedAt: toOptionalTimestamp(input.mergedAt) ?? (isMerged ? createdAt : null),
    closedAt: toOptionalTimestamp(input.closedAt) ?? (isClosed ? createdAt : null),
  };

  state.pulls.set(buildKey(repo.fullName, number), stored);

  return readPull(state, stored);
}

interface HeadSeed {
  readonly headRepo: string;
  readonly head: string;
  readonly base: string;
  readonly files: PullSeed['files'];
  readonly sha: string | undefined;
}

// The head's sha. A missing fork starts from the repo, and a missing branch from the base.
function writeHead(state: FakeState, repo: RepoRecord, seed: HeadSeed): string {
  if (!state.repos.has(seed.headRepo)) {
    createRepo(state, { fullName: seed.headRepo, parent: repo.fullName, private: repo.private });
  }

  const key = buildKey(seed.headRepo, seed.head);

  if (seed.files === undefined) {
    const branch = state.branches.get(key);

    if (branch === undefined) {
      throw new Error(`${seed.headRepo} has no branch ${seed.head}, so the pull needs files`);
    }

    return branch.sha;
  }

  const start = state.branches.get(buildKey(repo.fullName, seed.base))?.sha;

  if (!state.branches.has(key) && start !== undefined) {
    requireFreeBranchName(state, { repo: seed.headRepo, name: seed.head });

    const commits = new Map([
      ...(state.commits.get(repo.fullName) ?? []),
      ...(state.commits.get(seed.headRepo) ?? []),
    ]);

    state.commits.set(seed.headRepo, commits);

    state.branches.set(key, {
      repo: seed.headRepo,
      name: seed.head,
      sha: start,
      requiredChecks: [],
    });
  }

  return writeBranchCommit(state, {
    repo: seed.headRepo,
    branch: seed.head,
    files: seed.files,
    sha: seed.sha,
    message: 'change',
  });
}
