import { z } from 'zod';
import { pickGraphQLRefusal } from './pick-graphql-refusal.ts';
import { toNodeError } from './to-node-error.ts';
import type { Field, GraphQLCall, Resolved } from './types.ts';

const inputSchema = z.object({ threadId: z.string(), clientMutationId: z.string().nullish() });

interface ThreadMutationPayload {
  readonly thread: { readonly id: string; readonly isResolved: boolean };
  readonly clientMutationId: string | null;
}

// resolveReviewThread and unresolveReviewThread.
export function resolveThreadMutation(call: GraphQLCall, field: Field): Resolved {
  const input = inputSchema.safeParse(field.args['input']);
  const thread = call.state.reviewThreads.get(input.data?.threadId ?? '');
  const repo = call.state.repos.get(thread?.repo ?? '');

  if (thread === undefined || repo === undefined) {
    return toNodeError(input.data?.threadId);
  }

  const refusal = pickGraphQLRefusal(call, repo, { name: 'pull_requests', level: 'write' });

  if (refusal !== null) {
    return { isValid: false, error: refusal };
  }

  const isResolved = field.name === 'resolveReviewThread';

  call.state.reviewThreads.set(thread.id, { ...thread, isResolved });

  const value: ThreadMutationPayload = {
    thread: { id: thread.id, isResolved },
    clientMutationId: input.data?.clientMutationId ?? null,
  };

  return { isValid: true, value };
}
