import { posix } from 'node:path';
import { isRecord } from '@zgeoff/std';
import type { NameException, NameLeaksConfig } from './types.ts';

export type ParsedNameLeaksConfig =
  | { readonly kind: 'parsed'; readonly config: Required<NameLeaksConfig> }
  | { readonly kind: 'refused'; readonly reason: string };

// chex has no schema library at run time, so this reads the config field by field. An exception
// may hold other keys, such as the reason it exists, and the check ignores them. Each path comes
// back in the form git lists it, so `./src/` and `src` name the same folder.
export function parseNameLeaksConfig(config: unknown): ParsedNameLeaksConfig {
  if (!isRecord(config)) {
    return { kind: 'refused', reason: 'its default export is no object' };
  }

  const lists = ['folders', 'names', 'skip', 'plainWords', 'ignoredIdentifiers'] as const;

  const missing = lists.find(
    (key) => !isOptionalStrings(config[key], key !== 'folders' && key !== 'names'),
  );

  if (missing !== undefined) {
    return { kind: 'refused', reason: `${missing} is no list of strings` };
  }

  const exceptions = parseExceptions(config['exceptions']);

  if (exceptions === undefined) {
    return {
      kind: 'refused',
      reason: 'exceptions is no list of objects that each hold a where string and a names list',
    };
  }

  const owned = parseOwned(config['owned']);

  if (owned === undefined) {
    return { kind: 'refused', reason: 'owned is no plain object whose values are lists of paths' };
  }

  const folders = toStrings(config['folders']);
  const skip = toStrings(config['skip']);

  const outside = [
    ...folders,
    ...skip,
    ...exceptions.map((exception) => exception.where),
    ...owned.flatMap(([, paths]) => paths),
  ].find((path) => toRepoPath(path) === undefined);

  if (outside !== undefined) {
    return { kind: 'refused', reason: `${JSON.stringify(outside)} is no path inside the repo` };
  }

  return {
    kind: 'parsed',
    config: {
      folders: folders.map((path) => toGitPath(path)),
      names: [...new Set(toStrings(config['names']))],
      skip: skip.map((path) => toGitPath(path)),
      plainWords: toStrings(config['plainWords']),
      ignoredIdentifiers: toStrings(config['ignoredIdentifiers']),
      exceptions: exceptions.map((exception) => ({
        where: toGitPath(exception.where),
        names: exception.names,
      })),
      owned: Object.fromEntries(
        owned.map(([name, paths]) => [name, paths.map((path) => toGitPath(path))]),
      ),
    },
  };
}

function isOptionalStrings(value: unknown, isOptional: boolean): boolean {
  return (value === undefined && isOptional) || isStrings(value);
}

// A spread reads each hole of a sparse list as undefined, which is no string.
function isStrings(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) {
    return false;
  }

  const items: readonly unknown[] = value;

  return [...items].every((item) => typeof item === 'string');
}

function parseExceptions(value: unknown): readonly NameException[] | undefined {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    return undefined;
  }

  const exceptions: NameException[] = [];

  for (const item of value) {
    if (!isRecord(item) || typeof item['where'] !== 'string' || !isStrings(item['names'])) {
      return undefined;
    }

    exceptions.push({ where: item['where'], names: item['names'] });
  }

  return exceptions;
}

// The entries of owned, as pairs, so a name such as `__proto__` stays a name and sets no prototype
function parseOwned(value: unknown): readonly (readonly [string, readonly string[]])[] | undefined {
  if (value === undefined) {
    return [];
  }

  if (!isPlainObject(value)) {
    return undefined;
  }

  const owned: (readonly [string, readonly string[]])[] = [];

  for (const [name, paths] of Object.entries(value)) {
    if (!isStrings(paths)) {
      return undefined;
    }

    owned.push([name, paths]);
  }

  return owned;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

function toStrings(value: unknown): readonly string[] {
  return isStrings(value) ? value : [];
}

// The path as git lists it, or undefined for an empty or absolute path or one that leaves the repo.
// The repo root is `.`.
function toRepoPath(path: string): string | undefined {
  if (path === '') {
    return undefined;
  }

  const normal = posix.normalize(path).replace(/(?<=.)\/$/u, '');

  if (posix.isAbsolute(normal) || normal === '..' || normal.startsWith('../')) {
    return undefined;
  }

  return normal;
}

function toGitPath(path: string): string {
  return toRepoPath(path) ?? path;
}
