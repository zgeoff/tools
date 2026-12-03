import { hookFilePaths } from './constants.ts';
import type { HookFile, RepoState } from './types.ts';

interface CheckedPaths {
  readonly workflows: readonly string[];
  readonly hooks: readonly HookFile[];
}

const settingsPath = '.github/ci.yml';

// No path asks for every file. In a moved repo the rules read across files, so a path that is a
// workflow, .github/ci.yml, package.json or a lefthook file asks for every workflow and hook: its
// change can break the main run or the hook that the change did not touch.
export function pickCheckedPaths(
  asked: readonly string[],
  workflowPaths: readonly string[],
  state: RepoState,
): CheckedPaths {
  const isAll =
    asked.length === 0 ||
    (state.repo !== undefined &&
      asked.some(
        (path) =>
          path === settingsPath ||
          path === 'package.json' ||
          path.startsWith('.github/workflows/') ||
          hookFilePaths.includes(path),
      ));

  return isAll
    ? { workflows: workflowPaths, hooks: state.hooks }
    : { workflows: workflowPaths.filter((path) => asked.includes(path)), hooks: [] };
}
