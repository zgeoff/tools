import { toNodeID } from '../render/to-node-id.ts';
import type { FakeState } from '../state/types.ts';
import type { ReviewThreadRecord } from '../types.ts';
import { pickPageSlice } from './pick-page-slice.ts';
import type { CommentPayload, ThreadPayload } from './types.ts';

export function renderThread(state: FakeState, thread: ReviewThreadRecord): ThreadPayload {
  const comments = [...state.reviewComments.values()].filter(
    (comment) => comment.id === thread.rootCommentID || comment.inReplyTo === thread.rootCommentID,
  );

  const root = state.reviewComments.get(thread.rootCommentID);

  return {
    id: thread.id,
    isResolved: thread.isResolved,
    isOutdated: root?.line === null,
    path: root?.path ?? '',
    line: root?.line ?? null,
    comments: (args) => {
      const page = pickPageSlice(state, comments, args);

      return {
        totalCount: comments.length,
        nodes: page.items.map((comment): CommentPayload => {
          // GraphQL names a bot without the suffix that REST adds.
          const login = comment.author.replace(/\[bot\]$/u, '');

          return {
            id: toNodeID('PullRequestReviewComment', comment.id),
            databaseId: comment.id,
            fullDatabaseId: String(comment.id),
            body: comment.body,
            path: comment.path,
            createdAt: comment.createdAt,
            author: { __typename: state.users.get(comment.author)?.type ?? 'User', login },
          };
        }),
        pageInfo: page.pageInfo,
      };
    },
  };
}
