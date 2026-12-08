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
      : formatCanonical(current) === formatCanonical(ignores)
  ) {
    return undefined;
  }

  return `${next}\n`;
}

// Key order is format alone, so two lists that differ only in order count as the same.
function formatCanonical(ignores: AuditIgnores): string {
  return JSON.stringify(
    Object.keys(ignores)
      .toSorted()
      .map((id) => [id, JSON.stringify(ignores[id], Object.keys(ignores[id] ?? {}).toSorted())]),
  );
}
