import { posix } from 'node:path';

const maxLinks = 16;

// The path a write to the target lands on in a checkout: each folder of the path that is a
// symlink, in the tree, goes to the path it links to. The links map each symlink's path to its text.
// The file at the end of the path stays as it is.
export function resolveTargetPath(target: string, links: ReadonlyMap<string, string>): string {
  let path = target;

  for (let followed = 0; followed < maxLinks; followed += 1) {
    const folders = path.split('/').slice(0, -1);
    let prefix = '';
    let next: string | null = null;

    for (const [index, folder] of folders.entries()) {
      prefix = index === 0 ? folder : `${prefix}/${folder}`;

      const link = links.get(prefix);

      if (link !== undefined) {
        const rest = path.slice(prefix.length);

        if (posix.isAbsolute(link)) {
          throw new Error(`${prefix} links to ${link}, which leaves the repo`);
        }

        const resolved = posix.normalize(posix.join(posix.dirname(prefix), link));

        if (resolved.startsWith('..')) {
          throw new Error(`${prefix} links to ${link}, which leaves the repo`);
        }

        next = `${resolved}${rest}`;
        break;
      }
    }

    if (next === null) {
      return path;
    }

    path = next;
  }

  throw new Error(`${target} passes through more than ${maxLinks} symlinks`);
}
