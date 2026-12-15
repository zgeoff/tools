import type { FlagIssue } from '../types.ts';
import { formatFlagIssue } from './format-flag-issue.ts';

// The one line a person reads: the only issue with its flag, or a count of the issues.
export function buildUsageMessage(issues: readonly FlagIssue[]): string {
  const [first] = issues;

  return issues.length === 1 && first !== undefined
    ? formatFlagIssue(first)
    : `The command line has ${issues.length} problems.`;
}
