import type { StoredCommit } from '../state/types.ts';

// The sha and everything it reaches, nearest first.
export function collectAncestors(
  commits: ReadonlyMap<string, StoredCommit>,
  sha: string,
): Set<string> {
  const reached = new Set([sha]);

  // A set's iterator also visits what is added while it runs.
  for (const current of reached) {
    for (const parent of commits.get(current)?.parents ?? []) {
      reached.add(parent);
    }
  }

  return reached;
}
