import type { FlagIssue, FlagUsage } from '../types.ts';
import { buildUsageMessage } from './build-usage-message.ts';

export function buildFlagUsage(issues: readonly FlagIssue[]): FlagUsage {
  return { kind: 'usage', message: buildUsageMessage(issues), issues };
}
