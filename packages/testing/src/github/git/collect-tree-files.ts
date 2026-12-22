import type { FakeState, TreeEntry } from '../state/types.ts';
import { folderMode } from './constants.ts';

// Every file below the tree, by full path. With isKeepingEmptyFolders, which a caller that writes a
// tree from them needs, a folder with no entry comes too.
export function collectTreeFiles(
  state: FakeState,
  tree: string,
  isKeepingEmptyFolders = false,
  prefix = '',
): Map<string, TreeEntry> {
  const files = new Map<string, TreeEntry>();

  for (const [name, entry] of state.trees.get(tree) ?? []) {
    const path = `${prefix}${name}`;
    const isEmpty = state.trees.get(entry.sha)?.size === 0;

    if (entry.mode === folderMode && !(isEmpty && isKeepingEmptyFolders)) {
      const inner = collectTreeFiles(state, entry.sha, isKeepingEmptyFolders, `${path}/`);

      for (const [childPath, child] of inner) {
        files.set(childPath, child);
      }
    } else {
      files.set(path, entry);
    }
  }

  return files;
}
