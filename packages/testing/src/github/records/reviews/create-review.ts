import { readPull } from '../../pulls/read-pull.ts';
import { buildKey } from '../../state/build-key.ts';
import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { ReviewRecord, ReviewSeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';
import { createUser } from '../create-user.ts';

export function createReview(state: FakeState, input: ReviewSeed): ReviewRecord {
  const pull = state.pulls.get(buildKey(input.repo, input.number));

  if (pull === undefined) {
    throw new Error(`${input.repo} has no pull request ${input.number}`);
  }

  const id = createID(state, 'review', input.id);
  const submittedAt = input.submittedAt ?? formatTimestamp(state.settings.now());

  const value: ReviewRecord = {
    body: '',
    event: 'COMMENT',
    ...input,
    id,
    author: createUser(state, input.author ?? input.repo.split('/')[0] ?? '').login,
    commitSHA: input.commitSHA ?? readPull(state, pull).headSHA,
    submittedAt: toTimestamp(submittedAt),
  };

  return addRecord(state.reviews, id, value, 'review');
}
