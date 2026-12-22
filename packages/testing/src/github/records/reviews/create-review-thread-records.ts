import type { FakeState } from '../../state/types.ts';
import type { FakeGitHubRecords, ReviewThreadRecord } from '../../types.ts';
import { buildChanged } from '../build-changed.ts';
import { createRecords } from '../create-records.ts';

export function createReviewThreadRecords(state: FakeState): FakeGitHubRecords['reviewThreads'] {
  const records = createRecords({
    label: 'review thread',
    readAll: () => [...state.reviewThreads.values()],
    read: (id: string) => state.reviewThreads.get(id),
    add: (): ReviewThreadRecord => {
      throw new Error('a root review comment makes its thread');
    },
    change: (current, changes: Partial<Pick<ReviewThreadRecord, 'isResolved'>>) => {
      const next: ReviewThreadRecord = buildChanged(current, { ...changes, id: current.id });

      state.reviewThreads.set(current.id, next);

      return next;
    },
  });

  return { read: records.read, list: records.list, update: records.update };
}
