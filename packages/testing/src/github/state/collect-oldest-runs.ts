import type { CheckRunRecord } from '../types.ts';
import { collectOldestFirst } from './collect-oldest-first.ts';

// A run is as new as its completion, and one still going as new as its start.
export function collectOldestRuns(runs: Iterable<CheckRunRecord>): CheckRunRecord[] {
  return collectOldestFirst(runs, (run) => run.completedAt ?? run.startedAt);
}
