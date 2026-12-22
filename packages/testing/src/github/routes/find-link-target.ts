import { posix } from 'node:path';
import { symlinkMode } from '../git/constants.ts';
import type { FakeState, TreeEntry } from '../state/types.ts';

// The file a link points at, when the path is a link to a file in the tree.
export function findLinkTarget(
  state: FakeState,
  files: ReadonlyMap<string, TreeEntry>,
  path: string,
): TreeEntry | undefined {
  const link = files.get(path);
  const bytes = link?.mode === symlinkMode ? state.blobs.get(link.sha) : undefined;
  const target = posix.join(posix.dirname(path), new TextDecoder().decode(bytes));
  const entry = bytes === undefined ? undefined : files.get(target);

  return entry?.mode === symlinkMode ? undefined : entry;
}
