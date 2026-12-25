import { collectTreeFiles } from '../git/collect-tree-files.ts';
import { submoduleMode, symlinkMode } from '../git/constants.ts';
import type { FakeState, StoredCommit, TreeEntry } from '../state/types.ts';
import { buildTar } from './build-tar.ts';
import type { TarEntry } from './build-tar.ts';

// The gzipped tar of the commit's files, all below one folder, as git archive writes it.
export function buildArchive(state: FakeState, commit: StoredCommit, folder: string): Uint8Array {
  const entries = new Map<string, TarEntry>([[folder, { kind: 'folder', path: folder }]]);

  for (const [file, entry] of collectTreeFiles(state, commit.tree)) {
    // A folder comes before what it holds.
    const segments = file.split('/');

    for (let depth = 1; depth < segments.length; depth++) {
      const path = `${folder}/${segments.slice(0, depth).join('/')}`;

      entries.set(path, { kind: 'folder', path });
    }

    const path = `${folder}/${file}`;

    entries.set(path, buildTarEntry(state, path, entry));
  }

  const modifiedAtSeconds = Math.floor(Date.parse(commit.committer.date) / 1000);
  const tar = buildTar([...entries.values()], modifiedAtSeconds);

  return Bun.gzipSync(new Uint8Array(tar));
}

const executableMode = '100755';

function buildTarEntry(state: FakeState, path: string, entry: TreeEntry): TarEntry {
  // git archive writes a submodule as an empty folder.
  if (entry.mode === submoduleMode) {
    return { kind: 'folder', path };
  }

  const content = state.blobs.get(entry.sha) ?? new Uint8Array();

  if (entry.mode === symlinkMode) {
    // A byte order mark at the start is part of the target.
    const target = new TextDecoder('utf-8', { ignoreBOM: true }).decode(content);

    return { kind: 'symlink', path, target };
  }

  return { kind: 'file', path, content, isExecutable: entry.mode === executableMode };
}
