import { pickRepoRefusal } from '../http/pick-repo-refusal.ts';
import type { Permission } from '../http/types.ts';
import type { RepoRecord } from '../types.ts';
import type { GraphQLCall, GraphQLError } from './types.ts';

// The error that refuses the caller, or null when the caller may go on.
export function pickGraphQLRefusal(
  call: GraphQLCall,
  repo: RepoRecord,
  permission: Permission,
): GraphQLError | null {
  const refusal = pickRepoRefusal(call.state, {
    caller: call.caller,
    repo,
    permission,
    needsToken: true,
  });

  if (refusal === null) {
    return null;
  }

  return refusal.status === 404
    ? {
        type: 'NOT_FOUND',
        message: `Could not resolve to a Repository with the name '${repo.fullName}'.`,
      }
    : { type: 'FORBIDDEN', message: 'Resource not accessible by integration' };
}
