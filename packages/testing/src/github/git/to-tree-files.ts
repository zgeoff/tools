import type { TreeFiles } from '../../fs/types.ts';
import type { FakeState } from '../state/types.ts';
import { collectTreeFiles } from './collect-tree-files.ts';
import { symlinkMode } from './constants.ts';

// A tree as the kit writes one: a string for text, bytes for anything else, and links.
export function toTreeFiles(state: FakeState, tree: string): TreeFiles {
  const files = [...collectTreeFiles(state, tree)].map(([path, entry]) => {
    const bytes = state.blobs.get(entry.sha) ?? new Uint8Array();

    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);

    if (entry.mode === symlinkMode) {
      return [path, { symlink: text }] as const;
    }

    const isText = !bytes.includes(0) && Buffer.from(text).equals(bytes);

    return [path, isText ? text : new Uint8Array(bytes)] as const;
  });

  return Object.fromEntries<TreeFiles[string]>(files);
}
