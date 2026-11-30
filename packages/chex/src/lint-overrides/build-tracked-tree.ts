import { posix } from 'node:path';
import type { TrackedTree, TreeEntry } from './types.ts';

export function buildTrackedTree(
  entries: readonly TreeEntry[],
  linkTargets: ReadonlyMap<string, string>,
): TrackedTree {
  const directories = new Set<string>();

  for (const entry of entries) {
    for (
      let folder = posix.dirname(entry.path);
      folder !== '.' && !directories.has(folder);
      folder = posix.dirname(folder)
    ) {
      directories.add(folder);
    }
  }

  return {
    links: linkTargets,
    files: new Set(entries.filter((entry) => !entry.isLink).map((entry) => entry.path)),
    directories,
  };
}
