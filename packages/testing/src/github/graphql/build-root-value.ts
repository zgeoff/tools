import { resolveAutoMerge } from './resolve-auto-merge.ts';
import type { AutoMergeArgs, AutoMergePayload } from './resolve-auto-merge.ts';
import { resolveRefUpdate } from './resolve-ref-update.ts';
import type { RefUpdateArgs, RefUpdatePayload } from './resolve-ref-update.ts';
import { resolveRepository } from './resolve-repository.ts';
import type { RepositoryArgs } from './resolve-repository.ts';
import { resolveThreadMutation } from './resolve-thread-mutation.ts';
import type { ThreadMutationArgs, ThreadMutationPayload } from './resolve-thread-mutation.ts';
import type { GraphQLCall, RepositoryPayload } from './types.ts';

// The root fields of both kinds of operation. Their names are unique across the two.
export interface RootValue {
  readonly repository: (args: RepositoryArgs) => RepositoryPayload;
  readonly resolveReviewThread: (args: ThreadMutationArgs) => ThreadMutationPayload;
  readonly unresolveReviewThread: (args: ThreadMutationArgs) => ThreadMutationPayload;
  readonly updateRefs: (args: RefUpdateArgs) => RefUpdatePayload;
  readonly enablePullRequestAutoMerge: (args: AutoMergeArgs) => AutoMergePayload;
  readonly disablePullRequestAutoMerge: (args: AutoMergeArgs) => AutoMergePayload;
}

export function buildRootValue(call: GraphQLCall): RootValue {
  return {
    repository: (args) => resolveRepository(call, args),
    resolveReviewThread: (args) => resolveThreadMutation(call, true, args),
    unresolveReviewThread: (args) => resolveThreadMutation(call, false, args),
    updateRefs: (args) => resolveRefUpdate(call, args),
    enablePullRequestAutoMerge: (args) => resolveAutoMerge(call, true, args),
    disablePullRequestAutoMerge: (args) => resolveAutoMerge(call, false, args),
  };
}
