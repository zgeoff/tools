import { matchesGlob } from 'node:path';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';

// Picks the paths, from the package folder, that npm publishes as source, by the manifest's `files`
// list. A folder entry matches the paths under it, and `dist` stands for `src`, which builds it.
export function pickPublishedSources(manifest: unknown, paths: readonly string[]): string[] {
  const files = isRecord(manifest) && Array.isArray(manifest['files']) ? manifest['files'] : [];
  const patterns = files.filter((entry): entry is string => typeof entry === 'string');
  const includes = patterns.filter((pattern) => !pattern.startsWith('!'));

  const excludes = patterns
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => pattern.slice(1));

  return paths.filter(
    (path) =>
      /\.[cm]?[jt]sx?$/u.test(path) &&
      !path.endsWith('.d.ts') &&
      !/\.test\.[cm]?[jt]sx?$/u.test(path) &&
      includes.some((pattern) => isUnder(path, toSourcePattern(pattern))) &&
      !excludes.some((pattern) => isUnder(path, pattern)),
  );
}

function isUnder(path: string, pattern: string): boolean {
  return matchesGlob(path, pattern) || matchesGlob(path, `${pattern}/**`);
}

function toSourcePattern(pattern: string): string {
  return pattern === 'dist' ? 'src' : pattern;
}
