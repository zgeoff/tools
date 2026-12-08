import type { AuditIgnores } from './types.ts';

// A repo's config can name audit-ignores.json, such as a lint glob or a path map, so deleting an
// emptied file breaks that config; it stays as `{}` instead. An unchanged file is left as it is,
// because a change of format alone gives the pull request no title, and the commit step fails.
export function renderAuditIgnores(
  ignores: AuditIgnores,
  current: AuditIgnores | undefined,
): string | undefined {
  const next = JSON.stringify(ignores, null, 2);

  if (
    current === undefined
      ? Object.keys(ignores).length === 0
      : JSON.stringify(current, null, 2) === next
  ) {
    return undefined;
  }

  return `${next}\n`;
}
