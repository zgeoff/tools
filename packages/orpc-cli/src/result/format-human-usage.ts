import type { UsageResult } from '../types.ts';
import { formatIssue } from './format-issue.ts';

export function formatHumanUsage(usage: UsageResult): string {
  const issues =
    usage.issues === undefined || usage.issues.length === 0
      ? [{ message: usage.message }]
      : usage.issues;

  return issues.map((issue) => formatIssue(issue)).join('\n');
}
