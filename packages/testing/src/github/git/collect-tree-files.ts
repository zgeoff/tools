import type { FakeState, TreeEntry } from '../state/types.ts';
import { folderMode } from './constants.ts';

// Every file below the tree, by full path.
export function collectTreeFiles(
  state: FakeState,
  tree: string,
  prefix = '',
): Map<string, TreeEntry> {
  const files = new Map<string, TreeEntry>();

  for (const [name, entry] of state.trees.get(tree) ?? []) {
    const path = `${prefix}${name}`;

    if (entry.mode === folderMode) {
      for (const [childPath, child] of collectTreeFiles(state, entry.sha, `${path}/`)) {
        files.set(childPath, child);
      }
    } else {
      files.set(path, entry);
    }
  }

  return files;
}
