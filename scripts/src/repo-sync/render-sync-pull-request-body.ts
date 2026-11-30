import type { SyncedEntry } from './plan-retired-file-removal.ts';

export interface SyncPullRequestBodyFacts {
  // The commit of zgeoff/tools the run syncs from.
  readonly commit: string;

  readonly synced: readonly SyncedEntry[];
}

export function renderSyncPullRequestBody(facts: Readonly<SyncPullRequestBodyFacts>): string {
  const lines = facts.synced.map((entry) => `- \`${entry.name}\`: ${entry.description}`);

  return `Copied from zgeoff/tools at ${facts.commit} by the repo-sync workflow; edit the source there, not this copy. Each commit syncs one entry or pins the calls to zgeoff/tools workflows to that commit:\n\n${lines.join('\n')}`;
}
