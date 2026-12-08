import type { FlagIssue, FlagUsage } from '../types.ts';

export function buildFlagUsage(issues: readonly FlagIssue[]): FlagUsage {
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
