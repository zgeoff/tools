import type { TreeFiles } from './types.ts';

// The paths where the branch differs from main, added, removed or changed, outside the allowed
// ones. A branch that pins a newer commit cannot be compared file by file with the desired files,
// so this finds the diff that no sync of the manifest explains.
export function collectBranchExtraPaths(
  main: TreeFiles,
  branch: TreeFiles,
  allowed: ReadonlySet<string>,
): string[] {
  const paths = new Set([...main.keys(), ...branch.keys()]);

  return [...paths]
    .filter((path) => {
      const before = main.get(path);
      const after = branch.get(path);

      return before?.sha !== after?.sha || before?.mode !== after?.mode;
    })
    .filter((path) => !allowed.has(path))
    .toSorted();
}
