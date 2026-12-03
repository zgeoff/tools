import { match } from 'ts-pattern';
import type { RepoSync } from './types.ts';

export interface SyncSummaryFacts {
  readonly results: readonly RepoSync[];

  // The repos the App is installed on that the registry lacks, when the run looked for them.
  readonly unlisted: readonly string[];
}

export function renderSyncSummary(facts: Readonly<SyncSummaryFacts>): string {
  const rows = facts.results.map(
    (result) => `| ${result.repo} | ${result.outcome} | ${renderDetail(result)} |`,
  );

  const lines = ['## Repo sync', '', '| Repo | Outcome | Detail |', '| --- | --- | --- |', ...rows];

  if (facts.unlisted.length > 0) {
    lines.push(
      '',
      `The sync App is installed on ${facts.unlisted.join(', ')}, which sync/repos.json does not list.`,
    );
  }

  return `${lines.join('\n')}\n`;
}

function renderDetail(result: RepoSync): string {
  return match(result)
    .with({ outcome: 'current' }, () => '')
    .with({ outcome: 'pending' }, { outcome: 'held' }, { outcome: 'closed' }, (row) => `#${row.pr}`)
    .with({ outcome: 'updated' }, (row) => `#${row.pr}: ${row.entries.join(', ')}`)
    .with({ outcome: 'skipped' }, (row) => row.reason)
    .with({ outcome: 'failed' }, (row) => row.reason.replaceAll('\n', ' ').replaceAll('|', '/'))
    .exhaustive();
}
