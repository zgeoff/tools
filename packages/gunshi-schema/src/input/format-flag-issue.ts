import type { FieldFlag, FlagIssue } from '../types.ts';

// A flag, a path key and a message can each hold any character that ends a line, and an issue
// prints as one line. A positional prints as `<name>`, since the caller typed no flag for it.
export function formatFlagIssue(
  issue: FlagIssue,
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): string {
  const place = formatPlace(issue, fields);
  const line = place === undefined ? issue.message : `${place}: ${issue.message}`;

  return line.replaceAll(/\s*[\n\v\f\r\u0085\u2028\u2029]+\s*/gv, ' ');
}

function formatPlace(
  issue: FlagIssue,
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): string | undefined {
  const path =
    issue.path === undefined || issue.path.length === 0 ? undefined : issue.path.join('.');

  if (issue.flag === undefined) {
    return path;
  }

  const flag = formatFlag(issue.flag, fields);

  return path === undefined ? flag : `${flag} at ${path}`;
}

function formatFlag(
  name: string,
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): string {
  if (fields.some((field) => field.positional && field.flag === name)) {
    return `<${name}>`;
  }

  return name.length === 1 ? `-${name}` : `--${name}`;
}
