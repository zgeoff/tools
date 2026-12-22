import { buildKey } from '../../state/build-key.ts';
import { createID } from '../../state/create-id.ts';
import { toOptionalTimestamp } from '../../state/to-optional-timestamp.ts';
import { toTimestamp } from '../../state/to-timestamp.ts';
import type { FakeState } from '../../state/types.ts';
import type { FakeGitHubRecords, IssueCommentRecord, IssueRecord } from '../../types.ts';
import { buildChanged } from '../build-changed.ts';
import { createRecords } from '../create-records.ts';
import { createIssueComment } from './create-issue-comment.ts';
import { createIssue } from './create-issue.ts';

export function createIssueRecords(
  state: FakeState,
): Pick<FakeGitHubRecords, 'issues' | 'issueComments'> {
  return {
    issues: createRecords({
      label: 'issue',
      readAll: () => [...state.issues.values()],
      read: (key) => state.issues.get(buildKey(key.repo, key.number)),
      add: (input) => createIssue(state, input),
      change: (current, changes) => {
        const merged: IssueRecord = buildChanged(current, {
          ...changes,
          repo: current.repo,
          number: current.number,
        });

        const next: IssueRecord = {
          ...merged,
          createdAt: toTimestamp(merged.createdAt),
          updatedAt: toTimestamp(merged.updatedAt),
          closedAt: toOptionalTimestamp(merged.closedAt) ?? null,
        };

        createID(state, 'issue', next.id);

        state.issues.set(buildKey(current.repo, current.number), next);

        return next;
      },
    }),
    issueComments: createRecords({
      label: 'issue comment',
      readAll: () => [...state.issueComments.values()],
      read: (id) => state.issueComments.get(id),
      add: (input) => createIssueComment(state, input),
      change: (current, changes) => {
        const merged: IssueCommentRecord = buildChanged(current, { ...changes, id: current.id });

        const next: IssueCommentRecord = {
          ...merged,
          createdAt: toTimestamp(merged.createdAt),
          updatedAt: toTimestamp(merged.updatedAt),
        };

        state.issueComments.set(current.id, next);

        return next;
      },
    }),
  };
}
