import { isInside } from './is-inside.ts';

const sourcePattern = /\.tsx?$/u;
const testPattern = /\.test\.tsx?$/u;

// The production TypeScript files inside the folders: no test file, nothing under a test-utils
// folder, and none that the config skips.
export function pickCheckedFiles(
  trackedPaths: readonly string[],
  folders: readonly string[],
  skip: readonly string[],
): string[] {
  return trackedPaths.filter(
    (path) =>
      folders.some((folder) => isInside(path, folder)) &&
      sourcePattern.test(path) &&
      !testPattern.test(path) &&
      !path.split('/').includes('test-utils') &&
      !skip.includes(path),
  );
}
