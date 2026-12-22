import { z } from 'zod';
import { readPull } from '../pulls/read-pull.ts';
import { writePull } from '../pulls/write-pull.ts';
import { toNodeID } from '../render/to-node-id.ts';
import { createCallerUser } from '../routes/create-caller-user.ts';
import type { StoredPull } from '../state/types.ts';
import type { PullAutoMerge, PullRecord } from '../types.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { toNodeError } from './to-node-error.ts';
import type { Field, GraphQLCall, Resolved } from './types.ts';

const inputSchema = z.object({
  pullRequestId: z.string(),
  mergeMethod: z.enum(['MERGE', 'SQUASH', 'REBASE']).nullish(),
  commitHeadline: z.string().nullish(),
  commitBody: z.string().nullish(),
  expectedHeadOid: z.string().nullish(),
  clientMutationId: z.string().nullish(),
});

interface AutoMergePayload {
  readonly pullRequest: {
    readonly id: string;
    readonly number: number;
    readonly autoMergeRequest: { readonly mergeMethod: 'MERGE' | 'SQUASH' | 'REBASE' } | null;
  };
  readonly clientMutationId: string | null;
}

// enablePullRequestAutoMerge and disablePullRequestAutoMerge. The fake records the wish and never
// merges by itself.
export function resolveAutoMerge(call: GraphQLCall, field: Field): Resolved {
  const input = inputSchema.safeParse(field.args['input']);

  const stored = [...call.state.pulls.values()].find(
    (candidate) => toNodeID('PullRequest', candidate.id) === input.data?.pullRequestId,
  );

  const repo = call.state.repos.get(stored?.repo ?? '');

  if (!input.success || stored === undefined || repo === undefined) {
    return toNodeError(input.data?.pullRequestId);
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'pull_requests', level: 'write' });

  if (refusal !== null) {
    return { isValid: false, error: refusal };
  }

  const isEnabling = field.name === 'enablePullRequestAutoMerge';
  const pull = readPull(call.state, stored);
  const message = isEnabling ? pickEnableRefusal(pull, input.data) : null;

  if (message !== null) {
    return { isValid: false, error: { type: 'UNPROCESSABLE', message } };
  }

  const autoMerge = isEnabling ? buildAutoMerge(createCallerUser(call), stored, input.data) : null;

  writePull(call.state, stored, { autoMerge });

  const value: AutoMergePayload = {
    pullRequest: {
      id: input.data.pullRequestId,
      number: stored.number,
      autoMergeRequest:
        autoMerge === null ? null : { mergeMethod: input.data.mergeMethod ?? 'MERGE' },
    },
    clientMutationId: input.data.clientMutationId ?? null,
  };

  return { isValid: true, value };
}

type Input = z.infer<typeof inputSchema>;

function pickEnableRefusal(pull: PullRecord, input: Input): string | null {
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

function buildAutoMerge(enabledBy: string, stored: StoredPull, input: Input): PullAutoMerge {
  return {
    enabledBy,
    mergeMethod: methods[input.mergeMethod ?? 'MERGE'],
    commitTitle: input.commitHeadline ?? stored.title,
    commitMessage: input.commitBody ?? '',
  };
}
