import { buildUsageMessage } from '@zgeoff/gunshi-schema';
import type { FlagIssue } from '@zgeoff/gunshi-schema';
import type { UsageResult } from '../types.ts';

export function buildUsageResult(issues: readonly FlagIssue[]): UsageResult {
  return { kind: 'usage', message: buildUsageMessage(issues), issues };
}
