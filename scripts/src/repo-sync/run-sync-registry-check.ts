import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { collectSyncRegistryFaults } from './central/collect-sync-registry-faults.ts';
import { parseSyncRegistry } from './central/parse-sync-registry.ts';
import { parseSyncEntries } from './parse-sync-entries.ts';

export interface SyncRegistryCheckOptions {
  readonly readText: (path: string) => Promise<string>;

  readonly writeOutput: (text: string) => void;
  readonly writeError: (text: string) => void;
}

// Returns the exit code: 0 with no fault, 1 with faults, 2 when a file cannot be read or parsed.
export async function runSyncRegistryCheck(options: SyncRegistryCheckOptions): Promise<number> {
  try {
    const manifestText = await options.readText('sync/manifest.json');
    const registryText = await options.readText('sync/repos.json');

    const manifestValue: unknown = JSON.parse(manifestText);
    const registryValue: unknown = JSON.parse(registryText);
    const manifest = parseSyncEntries(manifestValue);
    const registry = parseSyncRegistry(registryValue);

    if (manifest === null || registry === null) {
      options.writeError('sync-registry: the manifest or the registry breaks its contract\n');

      return 2;
    }

    const manifestKeys = new Map(
      (Array.isArray(manifestValue) ? manifestValue : []).flatMap((entry: unknown) =>
        isRecord(entry) && typeof entry['name'] === 'string'
          ? [[entry['name'], Object.keys(entry)] as const]
          : [],
      ),
    );

    const faults = collectSyncRegistryFaults({ registry, manifest, manifestKeys });

    for (const fault of faults) {
      options.writeOutput(`${fault}\n`);
    }

    return faults.length === 0 ? 0 : 1;
  } catch (error) {
    options.writeError(
      `sync-registry: ${error instanceof Error ? error.message : String(error)}\n`,
    );

    return 2;
  }
}

if (import.meta.main) {
  process.exitCode = await runSyncRegistryCheck({
    readText: nodeFileSystem.readText,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}
