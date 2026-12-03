import type { TreeFiles } from './types.ts';

export function isSameTree(left: TreeFiles, right: TreeFiles): boolean {
  if (left.size !== right.size) {
    return false;
  }

  return [...left].every(([path, file]) => {
    const other = right.get(path);

    return other !== undefined && other.sha === file.sha && other.mode === file.mode;
  });
}
