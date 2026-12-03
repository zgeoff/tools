import type { TreeFiles } from './types.ts';

const workflowPattern = /^\.github\/workflows\/[^/]+\.ya?ml$/u;

// The workflow files of a tree, which hold the pins. A symlink holds none.
export function collectWorkflowPaths(files: TreeFiles): string[] {
  return [...files]
    .filter(([path, file]) => workflowPattern.test(path) && file.mode !== '120000')
    .map(([path]) => path)
    .toSorted();
}
