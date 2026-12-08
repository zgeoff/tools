import { buildUsageMessage } from '@zgeoff/gunshi-schema';
import type { FieldFlag, FlagIssue } from '@zgeoff/gunshi-schema';
import type { UsageResult } from '../types.ts';

export function buildUsageResult(
  issues: readonly FlagIssue[],
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): UsageResult {
  return { kind: 'usage', message: buildUsageMessage(issues, fields), issues };
}
