import { readPull } from '../../pulls/read-pull.ts';
import { buildKey } from '../../state/build-key.ts';
import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { ReviewCommentRecord, ReviewCommentSeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';
import { createUser } from '../create-user.ts';

// A reply joins the thread of the comment it names, and any other comment opens a thread.
export function createReviewComment(
  state: FakeState,
  input: ReviewCommentSeed,
): ReviewCommentRecord {
  const pull = state.pulls.get(buildKey(input.repo, input.number));

  if (pull === undefined) {
    throw new Error(`${input.repo} has no pull request ${input.number}`);
  }

  const root = pickRoot(state, input);
  const path = input.path ?? root?.path;

  if (path === undefined) {
    throw new Error('a review comment that replies to none needs a path');
  }

  const id = createID(state, 'review comment', input.id);
  const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));
  const line = input.line === undefined ? (root?.line ?? 1) : input.line;
  const startLine = input.startLine ?? null;

  const value: ReviewCommentRecord = {
    side: root?.side ?? 'RIGHT',
    body: '',
    reviewID: null,
    ...input,
    id,
    path,
    line,
    startLine,
    originalLine: input.originalLine ?? line ?? 1,
    originalStartLine: input.originalStartLine ?? startLine,
    inReplyTo: root?.id ?? null,
    author: createUser(state, input.author ?? input.repo.split('/')[0] ?? '').login,
    commitSHA: input.commitSHA ?? readPull(state, pull).headSHA,
    createdAt,
    updatedAt: toTimestamp(input.updatedAt ?? createdAt),
  };

  addRecord(state.reviewComments, id, value, 'review comment');

  if (root === undefined) {
    const threadID = `PRRT_${createID(state, 'review thread')}`;

    state.reviewThreads.set(threadID, {
      id: threadID,
      repo: input.repo,
      number: input.number,
      rootCommentID: id,
      isResolved: false,
    });
  }

  return value;
}

// The comment that opened the thread the reply joins, or undefined for a comment that replies to
// none.
function pickRoot(state: FakeState, input: ReviewCommentSeed): ReviewCommentRecord | undefined {
  if (input.inReplyTo === undefined || input.inReplyTo === null) {
    return undefined;
  }

  const parent = state.reviewComments.get(input.inReplyTo);

  if (parent === undefined || parent.repo !== input.repo || parent.number !== input.number) {
    throw new Error(`${input.repo} #${input.number} has no review comment ${input.inReplyTo}`);
  }

  return state.reviewComments.get(parent.inReplyTo ?? parent.id);
}
