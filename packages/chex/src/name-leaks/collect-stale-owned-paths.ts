import { isInside } from './is-inside.ts';
import type { NameLeak } from './types.ts';

// One fault per owned path inside the folders the check reads that holds no hit of its name. An
// owned path outside those folders is left alone.
export function collectStaleOwnedPaths(
  leaks: readonly NameLeak[],
  owned: Readonly<Record<string, readonly string[]>>,
  folders: readonly string[],
): string[] {
  return Object.entries(owned).flatMap(([name, paths]) =>
    paths
      .filter((path) => folders.some((folder) => isInside(path, folder)))
      .filter((path) => !leaks.some((leak) => leak.name === name && isInside(leak.file, path)))
      .map((path) => `the owned path ${path} of ${name} holds no ${name} name. Delete it.`),
  );
}
