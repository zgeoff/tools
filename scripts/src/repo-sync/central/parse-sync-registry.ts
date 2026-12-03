import { isRecord } from '../../../../packages/std/src/guards/is-record.ts';
import type { RegistryRepo, SyncRegistry } from './types.ts';

// Returns null when the registry breaks its contract: an object of repos, each with a boolean
// central, a list of include names with no repeat, and a list of skip names. It uses no package,
// since the dispatch job runs it without an install.
export function parseSyncRegistry(value: unknown): SyncRegistry | null {
  if (!isRecord(value)) {
    return null;
  }

  const registry = new Map<string, RegistryRepo>();

  for (const [name, repo] of Object.entries(value)) {
    const parsed = parseRegistryRepo(repo);

    if (parsed === null || !/^[^/\s]+\/[^/\s]+$/u.test(name)) {
      return null;
    }

    registry.set(name, parsed);
  }

  return registry;
}

function parseRegistryRepo(value: unknown): RegistryRepo | null {
  if (!isRecord(value) || typeof value['central'] !== 'boolean') {
    return null;
  }

  const include = value['include'];
  const skip = value['skip'];

  if (!isStringList(include) || !isStringList(skip) || new Set(include).size !== include.length) {
    return null;
  }

  return { central: value['central'], include, skip };
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
