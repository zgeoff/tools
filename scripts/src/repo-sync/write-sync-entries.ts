import { join } from 'node:path';
import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { collectUnreadManifestKeys } from './collect-unread-manifest-keys.ts';
import { parseSyncEntries } from './parse-sync-entries.ts';
import { pickSyncEntries } from './pick-sync-entries.ts';

export interface WriteSyncEntriesOptions {
  readonly cwd: string;
  readonly repo: string;
  readonly skip: string;
  readonly include: string;
  readonly outputPath: string;
  readonly fileSystem: Pick<FileSystem, 'appendText' | 'readText'>;

  // Receives the step's error lines.
  readonly writeOutput: (text: string) => void;
}

export async function writeSyncEntries(
  options: Readonly<WriteSyncEntriesOptions>,
): Promise<number> {
  const manifestText = await options.fileSystem.readText(join(options.cwd, 'sync/manifest.json'));

  const manifestValue: unknown = JSON.parse(manifestText);
  const manifest = parseSyncEntries(manifestValue);

  if (manifest === null) {
    options.writeOutput('::error::sync/manifest.json holds no list of valid entries\n');

    return 1;
  }

  const picked = pickSyncEntries({
    manifest,
    repo: options.repo,
    skip: options.skip,
    include: options.include,
  });

  if (picked.kind === 'refused') {
    options.writeOutput(`::error::${picked.message}\n`);

    return 1;
  }

  const unread = picked.entries
    .map((entry) => ({
      name: entry.name,
      keys: collectUnreadManifestKeys(findManifestEntry(manifestValue, entry.name)),
    }))
    .filter((found) => found.keys.length > 0);

  for (const found of unread) {
    options.writeOutput(
      `::error::${found.name} holds ${found.keys.join(', ')}, which these repo-sync scripts do not read, so the sync leaves it out; a run on a newer repo-sync pin reads it.\n`,
    );
  }

  const unreadNames = unread.map((found) => found.name);
  const entries = picked.entries.filter((entry) => !unreadNames.includes(entry.name));

  // repo-sync copies no file from zgeoff/skills, so an older tools ref whose entries read it fails
  // here.
  const skillsEntries = entries.filter((entry) =>
    entry.files.some((file) => file.repo === 'zgeoff/skills'),
  );

  if (skillsEntries.length > 0) {
    options.writeOutput(
      `::error::${skillsEntries.map((entry) => entry.name).join(', ')} takes its sources from zgeoff/skills, which repo-sync no longer copies from\n`,
    );

    return 1;
  }

  await writeStepOutputs(options.fileSystem, options.outputPath, {
    entries: JSON.stringify(entries),
    unread: unreadNames.join(','),
  });

  return 0;
}

function findManifestEntry(manifest: unknown, name: string): unknown {
  return Array.isArray(manifest)
    ? manifest.find((entry: unknown) => isRecord(entry) && entry['name'] === name)
    : undefined;
}

if (import.meta.main) {
  process.exitCode = await writeSyncEntries({
    cwd: process.cwd(),
    repo: process.env['REPO'] ?? '',
    skip: process.env['SKIP'] ?? '',
    include: process.env['INCLUDE'] ?? '',
    outputPath: process.env['GITHUB_OUTPUT'] ?? '',
    fileSystem: nodeFileSystem,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
