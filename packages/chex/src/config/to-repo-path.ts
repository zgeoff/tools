import { posix } from 'node:path';

// The path as git lists it, or undefined for an empty or absolute path or one that leaves the repo.
// The repo root is `.`.
export function toRepoPath(path: string): string | undefined {
  if (path === '') {
    return undefined;
  }

  const normal = posix.normalize(path).replace(/(?<=.)\/$/u, '');

  if (posix.isAbsolute(normal) || normal === '..' || normal.startsWith('../')) {
    return undefined;
  }

  return normal;
}
