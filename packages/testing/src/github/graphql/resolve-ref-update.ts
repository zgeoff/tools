import { collectAncestors } from '../git/collect-ancestors.ts';
import { hasClashingBranch } from '../git/has-clashing-branch.ts';
import { isClashingBranchName } from '../git/is-clashing-branch-name.ts';
import { isRefName } from '../git/is-ref-name.ts';
import { removeBranch } from '../git/remove-branch.ts';
import { toNodeID } from '../render/to-node-id.ts';
import { hasBranch } from '../routes/has-branch.ts';
import { buildKey } from '../state/build-key.ts';
import type { RepoRecord } from '../types.ts';
import { GraphQLRefusalError } from './graphql-refusal-error.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { toNodeError } from './to-node-error.ts';
import type { GraphQLCall } from './types.ts';

// The names and object ids are custom scalars, which GraphQL passes through as they came.
export interface RefUpdate {
  readonly name: unknown;
  readonly beforeOid?: unknown;
  readonly afterOid: unknown;
  readonly force?: boolean | null;
}

export interface RefUpdateArgs {
  readonly input: {
    readonly repositoryId: string;
    readonly refUpdates: readonly RefUpdate[];
    readonly clientMutationId?: string | null;
  };
}

export interface RefUpdatePayload {
  readonly clientMutationId: string | null;
}

const zeroOid = '0'.repeat(40);

// Moves, creates and deletes branches, all or none.
export function resolveRefUpdate(call: GraphQLCall, args: RefUpdateArgs): RefUpdatePayload {
  const input = args.input;

  const repo = [...call.state.repos.values()].find(
    (candidate) => toNodeID('Repository', candidate.id) === input.repositoryId,
  );

  if (repo === undefined) {
    throw toNodeError(input.repositoryId);
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'contents', level: 'write' });

  if (refusal !== null) {
    throw new GraphQLRefusalError(refusal);
  }

  const updates = input.refUpdates.map((update) => toRefChange(update));

  // The refs the request writes, which must fit beside each other too.
  const written = updates
    .filter((update) => update.afterOid !== zeroOid)
    .map((change) => change.name);

  for (const update of updates) {
    const message = pickUpdateRefusal(call, repo, update, written);

    if (message !== null) {
      throw new GraphQLRefusalError({ type: 'UNPROCESSABLE', message });
    }
  }

  for (const update of updates) {
    writeUpdate(call, repo, update);
  }

  return { clientMutationId: input.clientMutationId ?? null };
}

interface RefChange {
  readonly name: string;
  readonly beforeOid: string | undefined;
  readonly afterOid: string;
  readonly force: boolean;
}

function toRefChange(update: RefUpdate): RefChange {
  const before = update.beforeOid ?? undefined;

  return {
    name: requireString('name', update.name),
    beforeOid: before === undefined ? undefined : requireString('beforeOid', before),
    afterOid: requireString('afterOid', update.afterOid),
    force: update.force === true,
  };
}

// A value that is not a string names no ref and no object, so it is refused like a wrong one.
function requireString(field: string, value: unknown): string {
  if (typeof value !== 'string') {
    throw new GraphQLRefusalError({ type: 'UNPROCESSABLE', message: `${field} must be a string` });
  }

  return value;
}

const branchPrefix = 'refs/heads/';

// Why GitHub would refuse the update, or null when it would not.
function pickUpdateRefusal(
  call: GraphQLCall,
  repo: RepoRecord,
  update: RefChange,
  written: readonly string[],
): string | null {
  const name = update.name.slice(branchPrefix.length);

  if (!update.name.startsWith(branchPrefix) || name === '') {
    return `Reference name must start with ${branchPrefix}`;
  }

  const current = call.state.branches.get(buildKey(repo.fullName, name))?.sha;
  const before = update.beforeOid;

  if (before !== undefined && before !== (current ?? zeroOid)) {
    return `Reference ${update.name} does not point to ${before}`;
  }

  if (update.afterOid === zeroOid) {
    if (current === undefined) {
      return 'Reference does not exist';
    }

    return name === repo.defaultBranch ? 'Cannot delete the default branch' : null;
  }

  if (current === undefined && !hasBranch(call.state, repo.fullName)) {
    return 'Git Repository is empty.';
  }

  if (current === undefined && !isRefName(name)) {
    return `${update.name} is not a valid ref name.`;
  }

  if (
    current === undefined &&
    (hasClashingBranch(call.state, { repo: repo.fullName, name }) ||
      written.some((other) => isClashingBranchName(update.name, other)))
  ) {
    return 'Reference update failed';
  }

  const commits = call.state.commits.get(repo.fullName);

  if (commits?.has(update.afterOid) !== true) {
    return 'Object does not exist';
  }

  return current === undefined ||
    update.force ||
    collectAncestors(commits, update.afterOid).has(current)
    ? null
    : 'Update is not a fast forward';
}

function writeUpdate(call: GraphQLCall, repo: RepoRecord, update: RefChange): void {
  const name = update.name.slice(branchPrefix.length);
  const key = buildKey(repo.fullName, name);

  if (update.afterOid === zeroOid) {
    removeBranch(call.state, { repo: repo.fullName, name });

    return;
  }

  const branch = call.state.branches.get(key) ?? {
    repo: repo.fullName,
    name,
    requiredChecks: [],
  };

  call.state.branches.set(key, { ...branch, sha: update.afterOid });
}
