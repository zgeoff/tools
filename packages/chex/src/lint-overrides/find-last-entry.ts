import type { JSONCEntry } from './parse-jsonc-tree.ts';

// oxlint keeps the last of two equal keys in an object.
export function findLastEntry(entries: readonly JSONCEntry[], key: string): JSONCEntry | undefined {
  return entries.findLast((entry) => entry.key === key);
}
