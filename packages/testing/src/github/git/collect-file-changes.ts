import { basename } from 'node:path/posix';
import type { FakeState, TreeEntry } from '../state/types.ts';
import { buildPatch } from './build-patch.ts';

export interface FileChange {
  readonly path: string;
  readonly status: 'added' | 'removed' | 'modified' | 'changed' | 'renamed';

  // Where a renamed file was before.
  readonly previousPath?: string;
  readonly sha: string;
  readonly additions: number;
  readonly deletions: number;

  // null for a binary file, and when no line differs.
  readonly patch: string | null;
}

// What differs between two trees' files, by path. A file that moves with its contents unchanged is a
// rename. GitHub also pairs files that are only alike, which stay a removal and an addition here.
export function collectFileChanges(
  state: FakeState,
  before: ReadonlyMap<string, TreeEntry>,
  after: ReadonlyMap<string, TreeEntry>,
): FileChange[] {
  const paths = [...new Set([...before.keys(), ...after.keys()])].toSorted();
  const renames = collectRenames(before, after);

  const sources = new Set(renames.values());

  return paths.flatMap((path) => {
    const old = before.get(path);
    const next = after.get(path);
    const sha = next?.sha ?? old?.sha;
    const previousPath = renames.get(path);

    if (sha === undefined || (old?.sha === next?.sha && old?.mode === next?.mode)) {
      return [];
    }

    if (sources.has(path)) {
      return [];
    }

    if (previousPath !== undefined) {
      return [
        { path, previousPath, status: 'renamed', sha, additions: 0, deletions: 0, patch: null },
      ];
    }

    const oldText = toText(state, old);
    const newText = toText(state, next);
    const patch = oldText === null || newText === null ? null : buildPatch(oldText, newText);
    const status = pickStatus(old, next);

    return [
      {
        path,
        status,
        sha,
        additions: patch?.additions ?? 0,
        deletions: patch?.deletions ?? 0,
        patch: patch === null || patch.text === '' ? null : patch.text,
      },
    ];
  });
}

// The new path of each renamed file, with its old one. Each removed file is paired once, first with
// an added file of the same name, as git pairs them.
function collectRenames(
  before: ReadonlyMap<string, TreeEntry>,
  after: ReadonlyMap<string, TreeEntry>,
): Map<string, string> {
  const removed = Map.groupBy(
    [...before.keys()].filter((path) => !after.has(path)).toSorted(),
    (path) => toContentKey(before.get(path)),
  );

  const added = [...after.keys()].filter((path) => !before.has(path)).toSorted();

  const renames = new Map<string, string>();

  for (const path of added) {
    const sources = removed.get(toContentKey(after.get(path))) ?? [];
    const sameName = sources.findIndex((source) => basename(source) === basename(path));
    const [source] = sources.splice(Math.max(sameName, 0), 1);

    if (source !== undefined) {
      renames.set(path, source);
    }
  }

  return renames;
}

// Git never pairs a file with a symlink or a submodule, even when their contents match.
function toContentKey(entry: TreeEntry | undefined): string {
  const kind = entry?.mode.startsWith('100') === true ? 'file' : entry?.mode;

  return `${kind}:${entry?.sha}`;
}

// null for a binary file, which holds a NUL byte, as git decides it. A missing side is empty.
function toText(state: FakeState, entry: TreeEntry | undefined): string | null {
  const bytes = state.blobs.get(entry?.sha ?? '') ?? new Uint8Array();

  return bytes.subarray(0, 8000).includes(0)
    ? null
    : new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

function pickStatus(old: TreeEntry | undefined, next: TreeEntry | undefined): FileChange['status'] {
  if (old === undefined) {
    return 'added';
  }

  if (next === undefined) {
    return 'removed';
  }

  return old.sha === next.sha ? 'changed' : 'modified';
}
