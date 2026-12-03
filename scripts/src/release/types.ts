export interface MergedReleasePR {
  readonly number: number;

  readonly mergeCommit: string;

  // ISO 8601 text, which sorts in time order.
  readonly mergedAt: string;
}
