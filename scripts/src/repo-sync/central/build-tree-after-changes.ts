import { hashGitBlob } from './hash-git-blob.ts';
import type { EntryChange, TreeFiles } from './types.ts';

// The files of the tree after each commit of the changes lands on it.
export function buildTreeAfterChanges(
  files: TreeFiles,
  changes: readonly EntryChange[],
): TreeFiles {
  const applied = new Map(files);

  for (const change of changes) {
    for (const file of change.files) {
      if (file.kind === 'remove') {
        applied.delete(file.path);
      } else {
        applied.set(file.path, { sha: hashGitBlob(file.content), mode: file.mode });
      }
    }
  }

  return applied;
}
