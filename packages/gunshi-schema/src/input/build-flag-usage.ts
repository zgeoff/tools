import type { FlagIssue, FlagUsage } from '../types.ts';

export function buildFlagUsage(issues: readonly FlagIssue[]): FlagUsage {
  const [first] = issues;

  const message =
    issues.length === 1 && first !== undefined
      ? formatSummary(first)
      : `The command line has ${issues.length} problems.`;

  return { kind: 'usage', message, issues };
}

// A word of the command line can hold a line break, and the summary is one line.
function formatSummary(issue: FlagIssue): string {
  const dashes = issue.flag?.length === 1 ? '-' : '--';

  const text =
    issue.flag === undefined ? issue.message : `${dashes}${issue.flag}: ${issue.message}`;

  return text.replaceAll(/\s*[\r\n]+\s*/gv, ' ');
}
