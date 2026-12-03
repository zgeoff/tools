import type { SyncEntry } from '../parse-sync-entries.ts';
import type { SyncRegistry } from './types.ts';

export interface SyncRegistryFacts {
  readonly registry: SyncRegistry;
  readonly manifest: readonly SyncEntry[];

  // The keys the entries of the manifest hold, whatever their value; build and scripts go.
  readonly manifestKeys: ReadonlyMap<string, readonly string[]>;
}

const removedKeys = new Set(['build', 'scripts']);

export function collectSyncRegistryFaults(facts: Readonly<SyncRegistryFacts>): string[] {
  const names = new Set(facts.manifest.map((entry) => entry.name));
  const optIn = new Set(facts.manifest.filter((entry) => entry.optIn).map((entry) => entry.name));

  const faults: string[] = [];

  for (const [repo, settings] of facts.registry) {
    for (const name of settings.include) {
      if (!names.has(name)) {
        faults.push(`${repo} includes ${name}, which no manifest entry has`);
      } else if (!optIn.has(name)) {
        faults.push(`${repo} includes ${name}, which is not an opt-in entry`);
      }
    }

    for (const name of settings.skip) {
      if (!names.has(name)) {
        faults.push(`${repo} skips ${name}, which no manifest entry has`);
      }

      if (settings.include.includes(name)) {
        faults.push(`${repo} lists ${name} in both include and skip`);
      }
    }
  }

  for (const [name, keys] of facts.manifestKeys) {
    for (const key of keys.filter((candidate) => removedKeys.has(candidate))) {
      faults.push(`the entry ${name} uses ${key}, which the central sync does not run`);
    }
  }

  return faults;
}
