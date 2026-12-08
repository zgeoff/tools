import type { FlagIssue } from '@zgeoff/gunshi-schema';
import type { UsageResult } from '../types.ts';
import { formatIssue } from './format-issue.ts';

export function buildUsageResult(issues: readonly FlagIssue[]): UsageResult {
  const [first] = issues;

  const message =
    issues.length === 1 && first !== undefined
      ? formatIssue(first)
      : `The command line has ${issues.length} problems.`;

  return { kind: 'usage', message, issues };
}
