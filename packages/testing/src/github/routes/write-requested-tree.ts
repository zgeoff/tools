import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { folderMode } from '../git/constants.ts';
import { writeBlob } from '../git/write-blob.ts';
import { dropPath } from '../git/write-changed-tree.ts';
import { writeTree } from '../git/write-tree.ts';
import type { FakeState, TreeEntry } from '../state/types.ts';
import type { TreeChange } from './answer-tree.ts';

// Applies the entries of a create-tree request to the files, writes the tree and returns its sha.
export function writeRequestedTree(
  state: FakeState,
  files: Map<string, TreeEntry>,
  changes: readonly TreeChange[],
): string {
  for (const change of changes) {
    const path = change.path;
    const mode = change.mode;
    const sha = change.sha;
    const content = change.content;

    dropPath(files, path);

    if (content !== undefined) {
      files.set(path, { mode, sha: writeBlob(state, content) });
    } else if (mode === folderMode && typeof sha === 'string') {
      for (const [child, entry] of collectTreeFiles(state, sha, `${path}/`)) {
        files.set(child, entry);
      }
    } else if (typeof sha === 'string') {
      files.set(path, { mode, sha });
    }
  }

  return writeTree(state, files);
}
