import type { FakeState, TreeEntry } from '../state/types.ts';
import { buildPatch } from './build-patch.ts';

export interface FileChange {
  readonly path: string;
  readonly status: 'added' | 'removed' | 'modified' | 'changed';
  readonly sha: string;
  readonly additions: number;
  readonly deletions: number;

  // null for a binary file, and when no line differs.
  readonly patch: string | null;
}

// What differs between two trees' files, by path. A rename is a removal and an addition.
export function collectFileChanges(
  state: FakeState,
  before: ReadonlyMap<string, TreeEntry>,
  after: ReadonlyMap<string, TreeEntry>,
): FileChange[] {
  const paths = [...new Set([...before.keys(), ...after.keys()])].toSorted();

  return paths.flatMap((path) => {
    const old = before.get(path);
    const next = after.get(path);
    const sha = next?.sha ?? old?.sha;

    if (sha === undefined || (old?.sha === next?.sha && old?.mode === next?.mode)) {
      return [];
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
