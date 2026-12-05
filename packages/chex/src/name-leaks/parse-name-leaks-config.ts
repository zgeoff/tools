import { isRecord } from '@zgeoff/std';
import type { NameException, NameLeaksConfig } from './types.ts';

export type ParsedNameLeaksConfig =
  | { readonly kind: 'parsed'; readonly config: Required<NameLeaksConfig> }
  | { readonly kind: 'refused'; readonly reason: string };

// chex has no schema library at run time, so this reads the config field by field. An exception
// may hold other keys, such as the reason it exists, and the check ignores them.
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

  const exceptions = parseExceptions(config['exceptions'] ?? []);

  if (exceptions === undefined) {
    return {
      kind: 'refused',
      reason: 'exceptions is no list of objects that each hold a where string and a names list',
    };
  }

  const owned = parseOwned(config['owned'] ?? {});

  if (owned === undefined) {
    return { kind: 'refused', reason: 'owned is no object whose values are lists of paths' };
  }

  return {
    kind: 'parsed',
    config: {
      folders: toStrings(config['folders']),
      names: [...new Set(toStrings(config['names']))],
      skip: toStrings(config['skip']),
      plainWords: toStrings(config['plainWords']),
      ignoredIdentifiers: toStrings(config['ignoredIdentifiers']),
      exceptions,
      owned,
    },
  };
}

function isOptionalStrings(value: unknown, isOptional: boolean): boolean {
  return (value === undefined && isOptional) || isStrings(value);
}

function isStrings(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseExceptions(value: unknown): readonly NameException[] | undefined {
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

function parseOwned(value: unknown): Readonly<Record<string, readonly string[]>> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const owned: Record<string, readonly string[]> = {};

  for (const [name, paths] of Object.entries(value)) {
    if (!isStrings(paths)) {
      return undefined;
    }

    owned[name] = paths;
  }

  return owned;
}

function toStrings(value: unknown): readonly string[] {
  return isStrings(value) ? value : [];
}
