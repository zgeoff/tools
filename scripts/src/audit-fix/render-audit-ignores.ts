import type { AuditIgnores } from './types.ts';

// A repo's config can name audit-ignores.json, such as a lint glob or a path map, so deleting an
// emptied file breaks that config; it stays as `{}` instead.
export function renderAuditIgnores(ignores: AuditIgnores, fileExists: boolean): string | undefined {
  if (Object.keys(ignores).length === 0 && !fileExists) {
    return undefined;
  }

  return `${JSON.stringify(ignores, null, 2)}\n`;
}
