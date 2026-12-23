import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { folderMode } from '../git/constants.ts';
import { writeBlob } from '../git/write-blob.ts';
import { dropFilesAbove, dropPath } from '../git/write-changed-tree.ts';
import { writeTree } from '../git/write-tree.ts';
import type { FakeState, TreeEntry } from '../state/types.ts';
import type { TreeChange } from './answer-tree.ts';

// Applies the entries of a create-tree request to the files, writes the tree and returns its sha,
// or null when an entry deletes a path that holds nothing.
export function writeRequestedTree(
  state: FakeState,
  files: Map<string, TreeEntry>,
  changes: readonly TreeChange[],
): string | null {
  for (const change of changes) {
    const path = change.path;
    const mode = change.mode;
    const sha = change.sha;
    const content = change.content;

    if (sha === null && content === undefined && !hasPath(files, path)) {
      return null;
    }

    dropPath(files, path);

    if (content === undefined && typeof sha !== 'string') {
      continue;
    }

    dropFilesAbove(files, path);

    if (content !== undefined) {
      files.set(path, { mode, sha: writeBlob(state, content) });
    } else if (mode === folderMode && typeof sha === 'string' && state.trees.get(sha)?.size !== 0) {
      for (const [child, entry] of collectTreeFiles(state, sha, true, `${path}/`)) {
        files.set(child, entry);
      }
    } else if (typeof sha === 'string') {
      files.set(path, { mode, sha });
    }
  }

  return writeTree(state, files);
}

// Whether the path is a file, or a folder that holds one.
function hasPath(files: ReadonlyMap<string, TreeEntry>, path: string): boolean {
  return files.has(path) || [...files.keys()].some((candidate) => candidate.startsWith(`${path}/`));
}
