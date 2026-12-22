import { resolveAutoMerge } from './resolve-auto-merge.ts';
import { resolveRefUpdate } from './resolve-ref-update.ts';
import { resolveRepository } from './resolve-repository.ts';
import { resolveThreadMutation } from './resolve-thread-mutation.ts';
import type { Resolver } from './types.ts';

// The root fields the fake answers, by the kind of operation that names them.
export const resolvers: Readonly<Record<string, ReadonlyMap<string, Resolver>>> = {
  query: new Map([['repository', resolveRepository]]),
  mutation: new Map([
    ['resolveReviewThread', resolveThreadMutation],
    ['unresolveReviewThread', resolveThreadMutation],
    ['updateRefs', resolveRefUpdate],
    ['enablePullRequestAutoMerge', resolveAutoMerge],
    ['disablePullRequestAutoMerge', resolveAutoMerge],
  ]),
};
