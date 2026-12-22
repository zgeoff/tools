import { z } from 'zod';
import { collectAncestors } from '../git/collect-ancestors.ts';
import { isRefName } from '../git/is-ref-name.ts';
import { removeBranch } from '../git/remove-branch.ts';
import { toNodeID } from '../render/to-node-id.ts';
import { hasBranch } from '../routes/has-branch.ts';
import { buildKey } from '../state/build-key.ts';
import type { RepoRecord } from '../types.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { toNodeError } from './to-node-error.ts';
import type { Field, GraphQLCall, Resolved } from './types.ts';

const updateSchema = z.object({
  name: z.string(),
  beforeOid: z.string().nullish(),
  afterOid: z.string(),
  force: z.boolean().nullish(),
});

const inputSchema = z.object({
  repositoryId: z.string(),
  refUpdates: z.array(updateSchema),
  clientMutationId: z.string().nullish(),
});

interface RefUpdatePayload {
  readonly clientMutationId: string | null;
}

// Moves, creates and deletes branches, all or none.
export function resolveRefUpdate(call: GraphQLCall, field: Field): Resolved {
  const input = inputSchema.safeParse(field.args['input']);

  const repo = [...call.state.repos.values()].find(
    (candidate) => toNodeID('Repository', candidate.id) === input.data?.repositoryId,
  );

  if (!input.success || repo === undefined) {
    return toNodeError(input.data?.repositoryId);
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'contents', level: 'write' });

  if (refusal !== null) {
    return { isValid: false, error: refusal };
  }

  for (const update of input.data.refUpdates) {
    const message = pickUpdateRefusal(call, repo, update);

    if (message !== null) {
      return { isValid: false, error: { type: 'UNPROCESSABLE', message } };
    }
  }

  for (const update of input.data.refUpdates) {
    writeUpdate(call, repo, update);
  }

  const value: RefUpdatePayload = { clientMutationId: input.data.clientMutationId ?? null };

  return { isValid: true, value };
}

type RefUpdate = z.infer<typeof updateSchema>;

const zeroOid = '0'.repeat(40);
const branchPrefix = 'refs/heads/';

// Why GitHub would refuse the update, or null when it would not.
function pickUpdateRefusal(call: GraphQLCall, repo: RepoRecord, update: RefUpdate): string | null {
  const name = update.name.slice(branchPrefix.length);

  if (!update.name.startsWith(branchPrefix) || name === '') {
    return `Reference name must start with ${branchPrefix}`;
  }

  const current = call.state.branches.get(buildKey(repo.fullName, name))?.sha;
  const before = update.beforeOid ?? undefined;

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

  const commits = call.state.commits.get(repo.fullName);

  if (commits?.has(update.afterOid) !== true) {
    return 'Object does not exist';
  }

  return current === undefined ||
    update.force === true ||
    collectAncestors(commits, update.afterOid).has(current)
    ? null
    : 'Update is not a fast forward';
}

function writeUpdate(call: GraphQLCall, repo: RepoRecord, update: RefUpdate): void {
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
