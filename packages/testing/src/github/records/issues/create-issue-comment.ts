import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { IssueCommentRecord, IssueCommentSeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';
import { createUser } from '../create-user.ts';
import { requireNumbered } from '../require-numbered.ts';

export function createIssueComment(state: FakeState, input: IssueCommentSeed): IssueCommentRecord {
  requireNumbered(state, input.repo, input.number);

  const id = createID(state, 'issue comment', input.id);
  const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));

  const value: IssueCommentRecord = {
    body: '',
    ...input,
    id,
    author: createUser(state, input.author ?? input.repo.split('/')[0] ?? '').login,
    createdAt,
    updatedAt: toTimestamp(input.updatedAt ?? createdAt),
  };

  return addRecord(state.issueComments, id, value, 'issue comment');
}
