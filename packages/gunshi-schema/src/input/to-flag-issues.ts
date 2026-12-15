import type { FieldFlag, FlagIssue, SchemaIssue } from '../types.ts';

export function toFlagIssues(
  fields: readonly FieldFlag[],
  issues: readonly SchemaIssue[],
): FlagIssue[] {
  return issues.map((issue) => {
    const keys = (issue.path ?? []).map((segment) =>
      typeof segment === 'object' ? segment.key : segment,
    );

    const [first, ...rest] = keys;
    const field = fields.find((candidate) => candidate.field === first);
    const path = (field === undefined ? keys : rest).map((key) => toPathKey(key));

    return {
      ...(field === undefined ? {} : toPlace(field)),
      ...(path.length === 0 ? {} : { path }),
      message: issue.message,
    };
  });
}

function toPathKey(key: PropertyKey): string | number {
  return typeof key === 'number' ? key : String(key);
}

function toPlace(field: FieldFlag): Pick<FlagIssue, 'flag' | 'positional'> {
  return field.positional ? { positional: field.flag } : { flag: `--${field.flag}` };
}
