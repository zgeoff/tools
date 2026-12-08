import { formatFlagIssue } from '@zgeoff/gunshi-schema';
import type { FieldFlag } from '@zgeoff/gunshi-schema';
import type { UsageResult } from '../types.ts';

export function formatHumanUsage(
  usage: UsageResult,
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): string {
  const issues =
    usage.issues === undefined || usage.issues.length === 0
      ? [{ message: usage.message }]
      : usage.issues;

  return issues.map((issue) => formatFlagIssue(issue, fields)).join('\n');
}
