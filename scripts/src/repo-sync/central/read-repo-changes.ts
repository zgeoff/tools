import { buildToolsPin } from '../build-tools-pin.ts';
import type { SyncEntry } from '../parse-sync-entries.ts';
import { pickSyncEntries } from '../pick-sync-entries.ts';
import { planRetiredFileRemoval } from '../plan-retired-file-removal.ts';
import { toolsPinsEntry } from '../tools-pins-entry.ts';
import { collectToolsPins } from './collect-tools-pins.ts';
import { collectWorkflowPaths } from './collect-workflow-paths.ts';
import { isOldSyncStub, oldSyncStubPath } from './is-old-sync-stub.ts';
import type { BlobReader } from './make-blob-reader.ts';
import { makeOverlayBlobReader } from './make-overlay-blob-reader.ts';
import type { EntryChangesDependencies } from './read-entry-changes.ts';
import { readEntryChanges } from './read-entry-changes.ts';
import { readRetiredRemovals } from './read-retired-removals.ts';
import { resolveTargetPath } from './resolve-target-path.ts';
import type { ToolsCheckout } from './tools-checkout.ts';
import type { EntryChange, RegistryRepo, RepoChanges, TreeFiles } from './types.ts';

export interface RepoChangesDependencies extends EntryChangesDependencies {
  readonly checkout: ToolsCheckout;
  readonly blobs: BlobReader;

  // Whether a file that a pin decides differs between the pin and the synced commit.
  readonly probePinStale: (pin: string) => Promise<boolean>;
}

export interface RepoChangesRequest {
  readonly repo: string;
  readonly manifest: readonly SyncEntry[];
  readonly settings: RegistryRepo;
  readonly files: TreeFiles;
  readonly links: ReadonlyMap<string, string>;
  readonly syncSha: string;
  readonly marker: string;
}

// Computes what the sync branch must change on main for the repo to hold the synced files.
export async function readRepoChanges(
  dependencies: RepoChangesDependencies,
  request: Readonly<RepoChangesRequest>,
): Promise<RepoChanges> {
  const picked = pickSyncEntries({
    manifest: request.manifest,
    repo: request.repo,
    skip: request.settings.skip.join(','),
    include: request.settings.include.join(','),
  });

  if (picked.kind === 'refused') {
    throw new Error(picked.message);
  }

  const working = new Map(request.files);

  const entries = await readEntryChanges(dependencies, {
    repo: request.repo,
    entries: picked.entries,
    files: working,
    links: request.links,
    syncSha: request.syncSha,
    marker: request.marker,
  });

  const changes: EntryChange[] = [...entries.changes];

  const stub = await readOldStubRemoval(
    makeOverlayBlobReader(dependencies.blobs, changes),
    working,
    request.links,
  );

  if (stub !== null) {
    working.delete(stub.path);
    changes.push(stub.change);
  }

  const removed = await readRetiredRemovals(dependencies.checkout, {
    files: working,
    links: request.links,
    blobs: makeOverlayBlobReader(dependencies.blobs, changes),
    currentTargets: request.manifest.flatMap((entry) => entry.files.map((file) => file.target)),
    taken: entries.taken,
    skip: request.settings.skip,
    copied: entries.copied,
  });

  const retired = planRetiredFileRemoval({ exitCode: 0, removedText: removed.join('\n') });

  if (retired.kind === 'removed' && retired.paths.length > 0) {
    const paths = retired.paths.map((path) => resolveTargetPath(path, request.links));

    for (const path of paths) {
      working.delete(path);
    }

    changes.push({
      name: 'retired-files',
      description: retired.synced[0]?.description ?? '',
      subject: 'chore: remove the files zgeoff/tools no longer syncs',
      files: [...new Set(paths)].map((path) => ({ kind: 'remove', path })),
    });
  }

  const pins = await readPinChange(dependencies, request, working, changes);

  if (pins !== null) {
    changes.push(pins);
  }

  const listed = changes
    .filter((change) => change.name !== toolsPinsEntry.name || changes.length === 1)
    .map((change) => ({ name: change.name, description: change.description }));

  return { changes, listed };
}

const oldStubName = 'old-repo-sync-workflow';

async function readOldStubRemoval(
  blobs: BlobReader,
  files: TreeFiles,
  links: ReadonlyMap<string, string>,
): Promise<{ path: string; change: EntryChange } | null> {
  const path = resolveTargetPath(oldSyncStubPath, links);
  const file = files.get(path);

  if (file === undefined || file.mode === '120000') {
    return null;
  }

  const text = await blobs.readText(file.sha);

  if (!isOldSyncStub(text)) {
    return null;
  }

  return {
    path,
    change: {
      name: oldStubName,
      description: 'The old repo-sync workflow, which the sync that runs in zgeoff/tools replaces',
      subject: 'chore: remove the old repo-sync workflow',
      files: [{ kind: 'remove', path }],
    },
  };
}

// Moves every call to a zgeoff/tools workflow to the synced commit when the run changes anything
// else, or when a file that a pin decides changed since the pin.
async function readPinChange(
  dependencies: RepoChangesDependencies,
  request: Readonly<RepoChangesRequest>,
  working: TreeFiles,
  changes: readonly EntryChange[],
): Promise<EntryChange | null> {
  const blobs = makeOverlayBlobReader(dependencies.blobs, changes);

  const texts = new Map<string, string>();

  for (const path of collectWorkflowPaths(working)) {
    const file = working.get(path);

    if (file !== undefined) {
      const text = await blobs.readText(file.sha);

      texts.set(path, text);
    }
  }

  if (changes.length === 0) {
    const pins = collectToolsPins([...texts.values()]).filter((pin) => pin !== request.syncSha);

    const isStale = await anyPinStale(dependencies, pins);

    if (!isStale) {
      return null;
    }
  }

  const files = [...texts].flatMap(([path, text]) => {
    const pinned = buildToolsPin(text, request.syncSha);

    return pinned === text
      ? []
      : [
          {
            kind: 'write' as const,
            path,
            mode: working.get(path)?.mode ?? '100644',
            content: new TextEncoder().encode(pinned),
          },
        ];
  });

  if (files.length === 0) {
    return null;
  }

  return {
    name: toolsPinsEntry.name,
    description: toolsPinsEntry.description,
    subject: `chore: pin the zgeoff/tools workflows to ${request.syncSha.slice(0, 12)}`,
    files,
  };
}

async function anyPinStale(
  dependencies: RepoChangesDependencies,
  pins: readonly string[],
): Promise<boolean> {
  for (const pin of pins) {
    const isStale = await dependencies.probePinStale(pin);

    if (isStale) {
      return true;
    }
  }

  return false;
}
