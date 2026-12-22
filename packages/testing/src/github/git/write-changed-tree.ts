import type { TreeFiles } from '../../fs/types.ts';
import type { FakeState, TreeEntry } from '../state/types.ts';
import { collectTreeFiles } from './collect-tree-files.ts';
import { fileMode, symlinkMode } from './constants.ts';
import { writeBlob } from './write-blob.ts';
import { writeTree } from './write-tree.ts';

// The sha of the parent tree with the changes applied. A null entry deletes the file or folder.
export function writeChangedTree(
  state: FakeState,
  parentTree: string | null,
  changes: TreeFiles,
): string {
  const files =
    parentTree === null ? new Map<string, TreeEntry>() : collectTreeFiles(state, parentTree);

  for (const [path, content] of Object.entries(changes)) {
    dropPath(files, path);

    if (content === null) {
      continue;
    }

    const isLink = typeof content === 'object' && 'symlink' in content;
    const bytes = isLink ? content.symlink : content;

    files.set(path, { mode: isLink ? symlinkMode : fileMode, sha: writeBlob(state, bytes) });
  }

  return writeTree(state, files);
}

// Takes out the path, everything below it, and any file that stands where a folder of it must.
export function dropPath(files: Map<string, TreeEntry>, path: string): void {
  const segments = path.split('/');
  const ancestors = segments.map((_, index) => segments.slice(0, index + 1).join('/'));

  for (const ancestor of ancestors) {
    files.delete(ancestor);
  }

  for (const candidate of files.keys()) {
    if (candidate.startsWith(`${path}/`)) {
      files.delete(candidate);
    }
  }
}
