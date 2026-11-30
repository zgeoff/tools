import type { TreeEntry } from './types.ts';

// git ls-tree -z prints "<mode> <type> <object>\t<path>" per entry; mode 120000 is a link. An entry
// that is no file and no link, such as a submodule, drops out.
export function parseTreeEntries(output: string): TreeEntry[] {
  return output
    .split('\0')
    .filter((line) => line.includes('\t'))
    .flatMap((line): TreeEntry[] => {
      const tabIndex = line.indexOf('\t');
      const path = line.slice(tabIndex + 1);

      if (line.startsWith('120000 ')) {
        return [{ path, isLink: true }];
      }

      return / blob /u.test(line.slice(0, tabIndex)) ? [{ path, isLink: false }] : [];
    });
}
