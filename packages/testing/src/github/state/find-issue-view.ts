import { buildKey } from './build-key.ts';
import type { FakeState, StoredPull } from './types.ts';

// An issue or a pull request, as the issue routes see either.
export interface IssueView {
  readonly repo: string;
  readonly number: number;
  readonly id: number;
  readonly title: string;
  readonly body: string | null;
  readonly user: string;
  readonly state: 'open' | 'closed';
  readonly labels: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly closedAt: string | null;

  // null for an issue.
  readonly pull: Pick<StoredPull, 'mergedAt'> | null;
}

export function findIssueView(
  state: FakeState,
  repo: string,
  number: number,
): IssueView | undefined {
  const issue = state.issues.get(buildKey(repo, number));

  if (issue !== undefined) {
    return { ...issue, pull: null };
  }

  const pull = state.pulls.get(buildKey(repo, number));

  return pull === undefined ? undefined : { ...pull, pull };
}
