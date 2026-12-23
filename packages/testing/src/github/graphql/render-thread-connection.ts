import type { FakeState } from '../state/types.ts';
import type { PullKey } from '../types.ts';
import { pickPageSlice } from './pick-page-slice.ts';
import { renderThread } from './render-thread.ts';
import type { PageArgs, ThreadConnectionPayload } from './types.ts';

// A page of the pull request's review threads, oldest first, after the cursor.
export function renderThreadConnection(
  state: FakeState,
  pull: PullKey,
  args: PageArgs,
): ThreadConnectionPayload {
  const threads = [...state.reviewThreads.values()].filter(
    (thread) => thread.repo === pull.repo && thread.number === pull.number,
  );

  const page = pickPageSlice(state, threads, args);

  return {
    totalCount: threads.length,
    nodes: page.items.map((thread) => renderThread(state, thread)),
    pageInfo: page.pageInfo,
  };
}
