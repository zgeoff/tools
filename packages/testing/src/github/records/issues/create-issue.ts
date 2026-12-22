import { buildKey } from '../../state/build-key.ts';
import { createID } from '../../state/create-id.ts';
import { formatTimestamp } from '../../state/format-timestamp.ts';
import { toOptionalTimestamp } from '../../state/to-optional-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { IssueRecord, IssueSeed } from '../../types.ts';
import { addRecord } from '../add-record.ts';
import { createUser } from '../create-user.ts';

export function createIssue(state: FakeState, input: IssueSeed): IssueRecord {
  const repo = state.repos.get(input.repo);

  if (repo === undefined) {
    throw new Error(`no repo has the key ${JSON.stringify(input.repo)}`);
  }

  if (input.number !== undefined && state.pulls.has(buildKey(repo.fullName, input.number))) {
    throw new Error(`${repo.fullName} has a pull request ${input.number} already`);
  }

  // Issues and pull requests of a repo share one sequence.
  const number = createID(state, `number:${repo.fullName}`, input.number);
  const createdAt = toTimestamp(input.createdAt ?? formatTimestamp(state.settings.now()));
  const isClosed = input.state === 'closed';

  const value: IssueRecord = {
    title: `issue ${number}`,
    body: null,
    labels: [],
    ...input,
    number,
    id: createID(state, 'issue', input.id),
    user: createUser(state, input.user ?? repo.fullName.split('/')[0] ?? '').login,
    state: input.state ?? 'open',
    createdAt,
    updatedAt: toTimestamp(input.updatedAt ?? createdAt),
    closedAt: toOptionalTimestamp(input.closedAt) ?? (isClosed ? createdAt : null),
  };

  return addRecord(state.issues, buildKey(repo.fullName, number), value, 'issue');
}
