import { dirname } from 'node:path';

// The folder and each folder above it, nearest first, as module resolution walks them.
export function collectAncestorFolders(folder: string): string[] {
  const parent = dirname(folder);

  return parent === folder ? [folder] : [folder, ...collectAncestorFolders(parent)];
}
