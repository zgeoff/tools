import type { TrackedTree } from './types.ts';

const maxLinkHops = 40;

// Follows each tracked link on the way, a linked folder in the middle too, as the operating system
// would. Returns the tracked file the path ends at, or null when the path ends at no file, leaves
// the repo, loops, is absolute, or treats a file as a folder.
export function resolveTrackedPath(path: string, tree: Readonly<TrackedTree>): string | null {
  if (path.startsWith('/')) {
    return null;
  }

  const done: string[] = [];
  const pending = path.split('/');
  let hops = 0;

  while (pending.length > 0) {
    const segment = pending.shift();

    if (segment === undefined) {
      continue;
    }

    if (segment === '' || segment === '.' || segment === '..') {
      if (done.length > 0 && !tree.directories.has(done.join('/'))) {
        return null;
      }

      if (segment === '..') {
        if (done.length === 0) {
          return null;
        }

        done.pop();
      }

      continue;
    }

    done.push(segment);

    const target = tree.links.get(done.join('/'));

    if (target !== undefined) {
      hops += 1;

      if (hops > maxLinkHops || target.startsWith('/')) {
        return null;
      }

      done.pop();
      pending.unshift(...target.split('/'));
    }
  }

  const resolved = done.join('/');

  return tree.files.has(resolved) ? resolved : null;
}
