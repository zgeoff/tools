import type { FlagIssue } from '@zgeoff/gunshi-schema';
import type { UsageResult } from '../types.ts';

// The message is one line for a person, worded as the flag reader words its own.
export function buildUsageResult(issues: readonly FlagIssue[]): UsageResult {
  const [first] = issues;

  if (issues.length !== 1 || first === undefined) {
    return { kind: 'usage', message: `The command line has ${issues.length} problems.`, issues };
  }

  return {
    kind: 'usage',
    message: first.flag === undefined ? first.message : `--${first.flag}: ${first.message}`,
    issues,
  };
}
