import type { TreeEntry } from '../state/types.ts';

export interface MergedFiles {
  readonly files: Map<string, TreeEntry>;

  // The paths that both sides changed to different content.
  readonly conflicts: readonly string[];
}

// A three-way merge by path. It never merges inside a file.
export function buildMergedFiles(
  base: ReadonlyMap<string, TreeEntry>,
  ours: ReadonlyMap<string, TreeEntry>,
  theirs: ReadonlyMap<string, TreeEntry>,
): MergedFiles {
  const files = new Map(ours);

  const conflicts: string[] = [];

  for (const path of new Set([...base.keys(), ...theirs.keys()])) {
    const from = base.get(path);
    const mine = ours.get(path);
    const their = theirs.get(path);

    if (isSameEntry(mine, their) || isSameEntry(from, their)) {
      continue;
    }

    if (!isSameEntry(from, mine)) {
      conflicts.push(path);
    } else if (their === undefined) {
      files.delete(path);
    } else {
      files.set(path, their);
    }
  }

  return { files, conflicts };
}

function isSameEntry(left: TreeEntry | undefined, right: TreeEntry | undefined): boolean {
  return left?.sha === right?.sha && left?.mode === right?.mode;
}
