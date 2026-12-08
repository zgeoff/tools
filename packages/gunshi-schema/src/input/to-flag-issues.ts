import type { FieldFlag, FlagIssue, SchemaIssue } from '../types.ts';

// The first key of an issue's path picks the field, and so its flag. The rest of the path stays,
// and an issue whose first key is no field keeps its whole path.
export function toFlagIssues(
  fields: readonly FieldFlag[],
  issues: readonly SchemaIssue[],
): FlagIssue[] {
  return issues.map((issue) => {
    const keys = (issue.path ?? []).map((segment) => toKey(segment));
    const [first, ...rest] = keys;
    const field = fields.find((candidate) => candidate.field === first);
    const path = field === undefined ? keys : rest;

    return {
      ...(field === undefined ? {} : { flag: field.flag }),
      ...(path.length === 0 ? {} : { path }),
      message: issue.message,
    };
  });
}

function toKey(segment: PropertyKey | { readonly key: PropertyKey }): string | number {
  const key = typeof segment === 'object' ? segment.key : segment;

  return typeof key === 'number' ? key : String(key);
}
