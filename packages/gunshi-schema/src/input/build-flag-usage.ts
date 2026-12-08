import type { FieldFlag, FlagIssue, FlagUsage } from '../types.ts';
import { buildUsageMessage } from './build-usage-message.ts';

export function buildFlagUsage(
  issues: readonly FlagIssue[],
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): FlagUsage {
  return { kind: 'usage', message: buildUsageMessage(issues, fields), issues };
}
