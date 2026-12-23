import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { FakeGitHubRecords, ReviewCommentRecord, ReviewRecord } from '../../types.ts';
import { buildChanged } from '../build-changed.ts';
import { createRecords } from '../create-records.ts';
import { createReviewComment } from './create-review-comment.ts';
import { createReviewThreadRecords } from './create-review-thread-records.ts';
import { createReview } from './create-review.ts';

export function createReviewRecords(
  state: FakeState,
): Pick<FakeGitHubRecords, 'reviews' | 'reviewComments' | 'reviewThreads'> {
  return {
    reviews: createRecords({
      label: 'review',
      readAll: () => [...state.reviews.values()],
      read: (id) => state.reviews.get(id),
      add: (input) => createReview(state, input),
      change: (current, changes) => {
        const merged: ReviewRecord = buildChanged(current, { ...changes, id: current.id });
        const next: ReviewRecord = { ...merged, submittedAt: toTimestamp(merged.submittedAt) };

        state.reviews.set(current.id, next);

        return next;
      },
    }),
    reviewComments: createRecords({
      label: 'review comment',
      readAll: () => [...state.reviewComments.values()],
      read: (id) => state.reviewComments.get(id),
      add: (input) => createReviewComment(state, input),
      change: (current, changes) => {
        const merged: ReviewCommentRecord = buildChanged(current, { ...changes, id: current.id });

        const next: ReviewCommentRecord = {
          ...merged,
          createdAt: toTimestamp(merged.createdAt),
          updatedAt: toTimestamp(merged.updatedAt),
        };

        state.reviewComments.set(current.id, next);

        return next;
      },
    }),
    reviewThreads: createReviewThreadRecords(state),
  };
}
