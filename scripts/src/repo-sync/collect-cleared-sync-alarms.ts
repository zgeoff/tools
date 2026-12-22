import type { OpenIssue } from './parse-open-issues.ts';
import type { SyncPullRequest } from './parse-sync-pull-requests.ts';
import { renderSyncAlarmTitle } from './render-sync-alarm-title.ts';

export interface ClearedSyncAlarmFacts {
  // The open pull requests of the sync branch.
  readonly pullRequests: readonly SyncPullRequest[];

  readonly issues: readonly OpenIssue[];
}

export interface ClearedSyncAlarm {
  readonly issueNumber: number;
  readonly pullRequestNumber: number;
}

// The author of every issue that a workflow opens with its own GITHUB_TOKEN.
const alarmAuthor = 'app/github-actions';

// An alarm clears when its pull request is no longer open. Green checks do not clear it, because
// each sync run pushes the branch again, and its checks are pending until they fail once more.
export function collectClearedSyncAlarms(
  facts: Readonly<ClearedSyncAlarmFacts>,
): ClearedSyncAlarm[] {
  const openNumbers = new Set(facts.pullRequests.map((pullRequest) => pullRequest.number));

  return facts.issues.flatMap((issue) => {
    const pullRequestNumber = Number(/#(?<number>\d+)/u.exec(issue.title)?.groups?.['number']);

    return issue.author === alarmAuthor &&
      issue.title === renderSyncAlarmTitle(pullRequestNumber) &&
      !openNumbers.has(pullRequestNumber)
      ? [{ issueNumber: issue.number, pullRequestNumber }]
      : [];
  });
}
