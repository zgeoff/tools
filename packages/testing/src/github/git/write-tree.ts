import type { FakeState, TreeEntry } from '../state/types.ts';
import { buildObjectSHA } from './build-object-sha.ts';
import { folderMode } from './constants.ts';

// Writes the tree and its subtrees from files by full path, and returns the root's sha.
export function writeTree(state: FakeState, files: ReadonlyMap<string, TreeEntry>): string {
  const entries = new Map<string, TreeEntry>();
  const folders = new Map<string, Map<string, TreeEntry>>();

  for (const [path, entry] of files) {
    const slash = path.indexOf('/');

    if (slash === -1) {
      entries.set(path, entry);
      continue;
    }

    const name = path.slice(0, slash);
    const folder = folders.get(name) ?? new Map<string, TreeEntry>();

    folder.set(path.slice(slash + 1), entry);
    folders.set(name, folder);
  }

  for (const [name, folder] of folders) {
    entries.set(name, { mode: folderMode, sha: writeTree(state, folder) });
  }

  const sha = buildObjectSHA('tree', buildTreeContent(entries));

  state.trees.set(sha, entries);

  return sha;
}

// git orders a tree by name bytes, with a folder's name ending in a slash, and writes each mode
// without leading zeroes.
function buildTreeContent(entries: ReadonlyMap<string, TreeEntry>): Uint8Array {
  const sorted = [...entries]
    .map(([name, entry]) => {
      const sortName = entry.mode === folderMode ? `${name}/` : name;

      return { name, entry, order: Buffer.from(sortName) };
    })
    .toSorted((left, right) => Buffer.compare(left.order, right.order));

  return Buffer.concat(
    sorted.map((item) =>
      Buffer.concat([
        Buffer.from(`${item.entry.mode.replace(/^0+/u, '')} ${item.name}\0`),
        Buffer.from(item.entry.sha, 'hex'),
      ]),
    ),
  );
}
