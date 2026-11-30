const maxLinkHops = 40;

// Follows each tracked link on the way, a linked folder in the middle of the path too, as the
// operating system would. Returns the tracked file the path ends at, or null when the path leaves
// the repo, ends at nothing HEAD holds as a file, loops, or starts at the filesystem root.
export function resolveTrackedPath(
  path: string,
  links: ReadonlyMap<string, string>,
  files: ReadonlySet<string>,
): string | null {
  if (path.startsWith('/')) {
    return null;
  }

  const done: string[] = [];
  const pending = path.split('/');
  let hops = 0;

  while (pending.length > 0) {
    const segment = pending.shift();

    if (segment === undefined || segment === '' || segment === '.') {
      continue;
    }

    if (segment === '..') {
      if (done.length === 0) {
        return null;
      }

      done.pop();
      continue;
    }

    done.push(segment);

    const target = links.get(done.join('/'));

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

  return files.has(resolved) ? resolved : null;
}
