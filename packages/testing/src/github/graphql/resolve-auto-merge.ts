import { readPull } from '../pulls/read-pull.ts';
import { writePull } from '../pulls/write-pull.ts';
import { toNodeID } from '../render/to-node-id.ts';
import { createCallerUser } from '../routes/create-caller-user.ts';
import type { StoredPull } from '../state/types.ts';
import type { PullAutoMerge, PullRecord } from '../types.ts';
import { GraphQLRefusalError } from './graphql-refusal-error.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { renderGraphQLPull } from './render-graphql-pull.ts';
import { toNodeError } from './to-node-error.ts';
import type { GraphQLCall, PullPayload } from './types.ts';

export interface AutoMergeArgs {
  readonly input: {
    readonly pullRequestId: string;
    readonly mergeMethod?: 'MERGE' | 'SQUASH' | 'REBASE' | null;
    readonly commitHeadline?: string | null;
    readonly commitBody?: string | null;

    // A custom scalar, which GraphQL passes through as it came.
    readonly expectedHeadOid?: unknown;
    readonly clientMutationId?: string | null;
  };
}

export interface AutoMergePayload {
  readonly pullRequest: PullPayload;
  readonly clientMutationId: string | null;
}

// enablePullRequestAutoMerge and disablePullRequestAutoMerge. The fake records the wish and never
// merges by itself.
export function resolveAutoMerge(
  call: GraphQLCall,
  isEnabling: boolean,
  args: AutoMergeArgs,
): AutoMergePayload {
  const input = args.input;

  const stored = [...call.state.pulls.values()].find(
    (candidate) => toNodeID('PullRequest', candidate.id) === input.pullRequestId,
  );

  const repo = call.state.repos.get(stored?.repo ?? '');

  if (stored === undefined || repo === undefined) {
    throw toNodeError(input.pullRequestId);
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'pull_requests', level: 'write' });

  if (refusal !== null) {
    throw new GraphQLRefusalError(refusal);
  }

  const pull = readPull(call.state, stored);
  const message = isEnabling ? pickEnableRefusal(pull, input) : null;

  if (message !== null) {
    throw new GraphQLRefusalError({ type: 'UNPROCESSABLE', message });
  }

  const autoMerge = isEnabling ? buildAutoMerge(createCallerUser(call), stored, input) : null;

  writePull(call.state, stored, { autoMerge });

  return {
    pullRequest: renderGraphQLPull(call.state, { ...stored, autoMerge }),
    clientMutationId: input.clientMutationId ?? null,
  };
}

function pickEnableRefusal(pull: PullRecord, input: AutoMergeArgs['input']): string | null {
  if (pull.state !== 'open') {
    return 'Pull request is closed';
  }

  if (pull.draft) {
    return 'Pull request is in draft state';
  }

  return (input.expectedHeadOid ?? pull.headSHA) === pull.headSHA
    ? null
    : 'Head branch was modified. Review and try the merge again.';
}

const methods = { MERGE: 'merge', SQUASH: 'squash', REBASE: 'rebase' } as const;

function buildAutoMerge(
  enabledBy: string,
  stored: StoredPull,
  input: AutoMergeArgs['input'],
): PullAutoMerge {
  return {
    enabledBy,
    mergeMethod: methods[input.mergeMethod ?? 'MERGE'],
    commitTitle: input.commitHeadline ?? stored.title,
    commitMessage: input.commitBody ?? '',
  };
}
