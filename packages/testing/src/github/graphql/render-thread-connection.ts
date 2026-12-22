import { toNodeID } from '../render/to-node-id.ts';
import type { FakeState } from '../state/types.ts';
import type { PullKey, ReviewThreadRecord } from '../types.ts';
import type { Field } from './types.ts';

interface PageInfoPayload {
  readonly hasNextPage: boolean;
  readonly endCursor: string | null;
}

interface CommentPayload {
  readonly id: string;
  readonly databaseId: number;
  readonly fullDatabaseId: string;
  readonly body: string;
  readonly path: string;
  readonly createdAt: string;
  readonly author: { readonly login: string };
}

interface ThreadPayload {
  readonly id: string;
  readonly isResolved: boolean;
  readonly isOutdated: boolean;
  readonly path: string;
  readonly line: number | null;
  readonly comments: {
    readonly totalCount: number;
    readonly nodes: readonly CommentPayload[];
    readonly pageInfo: PageInfoPayload;
  };
}

interface ThreadConnectionPayload {
  readonly totalCount: number;
  readonly nodes: readonly ThreadPayload[];
  readonly pageInfo: PageInfoPayload;
}

// A page of the pull request's review threads, oldest first, after the cursor.
export function renderThreadConnection(
  state: FakeState,
  pull: PullKey,
  field: Field,
): ThreadConnectionPayload {
  const threads = [...state.reviewThreads.values()].filter(
    (thread) => thread.repo === pull.repo && thread.number === pull.number,
  );

  const start = parseCursor(field.args['after']);
  const first = field.args['first'];
  const end = start + pickCount(state, first);
  const page = threads.slice(start, end);
  const comments = field.fields.flatMap(collectCommentFields);
  const endCursor = page.length === 0 ? null : toCursor(start + page.length);

  return {
    totalCount: threads.length,
    nodes: page.map((thread) => renderThread(state, thread, comments[0])),
    pageInfo: {
      hasNextPage: end < threads.length,
      endCursor,
    },
  };
}

function parseCursor(cursor: unknown): number {
  return typeof cursor === 'string'
    ? Number(Buffer.from(cursor, 'base64url').toString().replace('cursor:', '')) || 0
    : 0;
}

function pickCount(state: FakeState, first: unknown): number {
  const wanted = typeof first === 'number' ? first : 100;

  return Math.min(wanted, state.settings.maxPageSize);
}

function collectCommentFields(field: Field): readonly Field[] {
  return field.name === 'comments' ? [field] : field.fields.flatMap(collectCommentFields);
}

function toCursor(index: number): string {
  return Buffer.from(`cursor:${index}`).toString('base64url');
}

function renderThread(
  state: FakeState,
  thread: ReviewThreadRecord,
  field: Field | undefined,
): ThreadPayload {
  const comments = [...state.reviewComments.values()].filter(
    (comment) => comment.id === thread.rootCommentID || comment.inReplyTo === thread.rootCommentID,
  );

  const root = state.reviewComments.get(thread.rootCommentID);
  const first = field?.args['first'];
  const count = pickCount(state, first);
  const shown = Math.min(count, comments.length);

  return {
    id: thread.id,
    isResolved: thread.isResolved,
    isOutdated: root?.line === null,
    path: root?.path ?? '',
    line: root?.line ?? null,
    comments: {
      totalCount: comments.length,
      nodes: comments.slice(0, count).map((comment): CommentPayload => ({
        id: toNodeID('PullRequestReviewComment', comment.id),
        databaseId: comment.id,

        // A BigInt, which GraphQL writes as a string.
        fullDatabaseId: String(comment.id),
        body: comment.body,
        path: comment.path,
        createdAt: comment.createdAt,

        // GraphQL names a bot without the suffix that REST adds.
        author: { login: comment.author.replace(/\[bot\]$/u, '') },
      })),
      pageInfo: {
        hasNextPage: count < comments.length,
        endCursor: shown === 0 ? null : toCursor(shown),
      },
    },
  };
}
