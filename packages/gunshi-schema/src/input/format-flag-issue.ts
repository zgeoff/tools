import type { FlagIssue } from '../types.ts';

// A flag, a path key and a message can each hold any character that ends a line, and an issue
// prints as one line. A positional prints as `<name>`, since the caller typed no flag for it.
export function formatFlagIssue(issue: FlagIssue): string {
  const place = formatPlace(issue);
  const line = place === undefined ? issue.message : `${place}: ${issue.message}`;

  return line.replaceAll(/\s*[\n\v\f\r\u0085\u2028\u2029]+\s*/gv, ' ');
}

function formatPlace(issue: FlagIssue): string | undefined {
  const path =
    issue.path === undefined || issue.path.length === 0 ? undefined : issue.path.join('.');

  const name = issue.flag ?? (issue.positional === undefined ? undefined : `<${issue.positional}>`);

  if (name === undefined) {
    return path;
  }

  return path === undefined ? name : `${name} at ${path}`;
}
