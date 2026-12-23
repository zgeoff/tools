import { GraphQLRefusalError } from './graphql-refusal-error.ts';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { renderThread } from './render-thread.ts';
import { toNodeError } from './to-node-error.ts';
import type { GraphQLCall, ThreadPayload } from './types.ts';

export interface ThreadMutationArgs {
  readonly input: { readonly threadId: string; readonly clientMutationId?: string | null };
}

export interface ThreadMutationPayload {
  readonly thread: ThreadPayload;
  readonly clientMutationId: string | null;
}

// resolveReviewThread and unresolveReviewThread.
export function resolveThreadMutation(
  call: GraphQLCall,
  isResolved: boolean,
  args: ThreadMutationArgs,
): ThreadMutationPayload {
  const input = args.input;
  const thread = call.state.reviewThreads.get(input.threadId);
  const repo = call.state.repos.get(thread?.repo ?? '');

  if (thread === undefined || repo === undefined) {
    throw toNodeError(input.threadId);
  }

  // GitHub documents neither, but App owners report that pull request write alone is refused:
  // https://github.com/orgs/community/discussions/44650
  const refusal =
    pickGraphQLRefusal(call, repo, { name: 'pull_requests', level: 'write' }) ??
    pickGraphQLRefusal(call, repo, { name: 'contents', level: 'write' });

  if (refusal !== null) {
    throw new GraphQLRefusalError(refusal);
  }

  const changed = { ...thread, isResolved };

  call.state.reviewThreads.set(thread.id, changed);

  return {
    thread: renderThread(call.state, changed),
    clientMutationId: input.clientMutationId ?? null,
  };
}
