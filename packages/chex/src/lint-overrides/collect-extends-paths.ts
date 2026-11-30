import { posix } from 'node:path';
import { findLastEntry } from './find-last-entry.ts';
import { joinRawPath } from './join-raw-path.ts';
import type { JSONCNode } from './parse-jsonc-tree.ts';
import type { ConfigReference } from './types.ts';

// oxlint resolves each entry against the folder of the config, so a link counts by its own folder.
// An entry that is no path, such as a package specifier, may name a tracked file, and otherwise
// names a package whose shared config sets the rules.
export function collectExtendsPaths(path: string, root: JSONCNode): ConfigReference[] {
  const extendsEntry = root.kind === 'object' ? findLastEntry(root.entries, 'extends') : undefined;

  if (extendsEntry?.value.kind !== 'array') {
    return [];
  }

  return extendsEntry.value.items.flatMap((item) =>
    item.kind === 'literal'
      ? [
          {
            path: joinRawPath(posix.dirname(path), item.text),
            isOptional: isPackageLike(item.text),
          },
        ]
      : [],
  );
}

function isPackageLike(entry: string): boolean {
  return !/^(?:\.{1,2}(?:\/|$)|\/)/u.test(entry) || entry.split('/').includes('node_modules');
}
