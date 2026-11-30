import { posix } from 'node:path';
import { parseJSONCTree } from './parse-jsonc-tree.ts';

// oxlint resolves each entry against the folder of the config, so a link counts by its own folder.
// A scoped package specifier is left out: the shared config of a package sets the rules. An
// absolute entry stays absolute, so the caller reports it.
export function collectExtendsPaths(path: string, text: string): string[] {
  const root = parseJSONCTree(path, text);

  const extendsEntry =
    root.kind === 'object' ? root.entries.find((entry) => entry.key === 'extends') : undefined;

  if (extendsEntry?.value.kind !== 'array') {
    return [];
  }

  return extendsEntry.value.items.flatMap((item) => {
    if (item.kind !== 'literal' || item.text.startsWith('@')) {
      return [];
    }

    return [item.text.startsWith('/') ? item.text : posix.join(posix.dirname(path), item.text)];
  });
}
