import type { FlagIssue } from '@zgeoff/gunshi-schema';

// A flag, a path key and a message can each hold a line break, and an issue prints as one line.
export function formatIssue(issue: FlagIssue): string {
  const place = formatPlace(issue);
  const line = place === undefined ? issue.message : `${place}: ${issue.message}`;

  return line.replaceAll(/\s*[\r\n]+\s*/gv, ' ');
}

function formatPlace(issue: FlagIssue): string | undefined {
  const path =
    issue.path === undefined || issue.path.length === 0 ? undefined : issue.path.join('.');

  if (issue.flag === undefined) {
    return path;
  }

  const flag = issue.flag.length === 1 ? `-${issue.flag}` : `--${issue.flag}`;

  return path === undefined ? flag : `${flag} at ${path}`;
}
