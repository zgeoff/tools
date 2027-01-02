import type { RefreshToken } from './read-refresh-token.ts';

// The same key for two refreshes of one token that ask for the same scopes and resources. A field
// the request leaves out asks for what the token holds. better-auth keeps the last repeated scope.
export function buildRefreshRequestKey(
  form: Readonly<URLSearchParams>,
  refreshing: Pick<RefreshToken, 'scopes' | 'resources'>,
): string {
  const scopes = form.getAll('scope').at(-1)?.split(' ') ?? refreshing.scopes;
  const resources = form.has('resource') ? form.getAll('resource') : refreshing.resources;

  return JSON.stringify([toSortedSet(scopes), toSortedSet(resources)]);
}

function toSortedSet(values: readonly string[]): string[] {
  return [...new Set(values)].toSorted();
}
