import type { TreeEntry } from '../state/types.ts';

export interface MergedFiles {
  readonly files: Map<string, TreeEntry>;

  // The paths that both sides changed to different content, and those where one side has a file and
  // the other a folder.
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

  return { files, conflicts: [...conflicts, ...collectFileFolderClashes(files)] };
}

function isSameEntry(left: TreeEntry | undefined, right: TreeEntry | undefined): boolean {
  return left?.sha === right?.sha && left?.mode === right?.mode;
}

// The paths that stand below a file, so that one path is a file on one side and a folder on the
// other.
function collectFileFolderClashes(files: ReadonlyMap<string, TreeEntry>): readonly string[] {
  return [...files.keys()].filter((path) => {
    const segments = path.split('/');

    return segments.slice(1).some((_, index) => files.has(segments.slice(0, index + 1).join('/')));
  });
}
