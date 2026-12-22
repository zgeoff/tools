import { toNodeID } from '../render/to-node-id.ts';
import type { FakeState, StoredPull } from '../state/types.ts';
import { renderThreadConnection } from './render-thread-connection.ts';
import type { PullPayload } from './types.ts';

const methods = { merge: 'MERGE', squash: 'SQUASH', rebase: 'REBASE' } as const;

export function renderGraphQLPull(state: FakeState, pull: StoredPull): PullPayload {
  const autoMerge = pull.autoMerge;

  return {
    id: toNodeID('PullRequest', pull.id),
    number: pull.number,
    autoMergeRequest: autoMerge === null ? null : { mergeMethod: methods[autoMerge.mergeMethod] },
    reviewThreads: (args) => renderThreadConnection(state, pull, args),
  };
}
