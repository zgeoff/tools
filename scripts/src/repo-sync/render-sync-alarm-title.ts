// The title identifies an alarm, so a change to it orphans every alarm that is open.
export function renderSyncAlarmTitle(pullRequestNumber: number): string {
  return `repo-sync: pull request #${pullRequestNumber} is red for more than a day`;
}
