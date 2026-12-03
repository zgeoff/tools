import { collectNeededNames } from './collect-needed-names.ts';
import type { SyncEntry } from './parse-sync-entries.ts';
import { selectSyncFiles } from './select-sync-files.ts';

export interface SyncEntrySelection {
  readonly manifest: readonly SyncEntry[];

  // The repo that syncs, as owner/name; a file whose except list names it is no delivery.
  readonly repo: string;

  // Comma-separated entry names, as the skip and include inputs hold them.
  readonly skip: string;
  readonly include: string;
}

export type PickedSyncEntries =
  | {
      readonly kind: 'picked';
      readonly entries: readonly SyncEntry[];
    }
  | { readonly kind: 'refused'; readonly message: string };

export function pickSyncEntries(selection: SyncEntrySelection): PickedSyncEntries {
  const skip = parseEntryNames(selection.skip);
  const include = parseEntryNames(selection.include);

  const optIn = new Set(
    selection.manifest.filter((entry) => entry.optIn).map((entry) => entry.name),
  );

  const unknown = include.filter((name) => !optIn.has(name));

  if (unknown.length > 0) {
    return {
      kind: 'refused',
      message: `include lists no opt-in manifest entry: ${formatLogNames(unknown)}`,
    };
  }

  const both = include.filter((name) => skip.includes(name));

  if (both.length > 0) {
    return { kind: 'refused', message: `skip and include both list: ${formatLogNames(both)}` };
  }

  const names = new Set(selection.manifest.map((entry) => entry.name));

  const unknownNeeds = selection.manifest.flatMap((entry) =>
    entry.needs.filter((name) => !names.has(name)).map((name) => `${entry.name} needs ${name}`),
  );

  if (unknownNeeds.length > 0) {
    return {
      kind: 'refused',
      message: `needs lists no manifest entry: ${formatLogNames(unknownNeeds)}`,
    };
  }

  const requested = selection.manifest
    .filter((entry) => !skip.includes(entry.name))
    .filter((entry) => !entry.optIn || include.includes(entry.name));

  const taken = collectNeededNames(selection.manifest, requested, skip);
  const entries = selection.manifest.filter((entry) => taken.has(entry.name));
  const shared = collectSharedTargets(entries, selection.repo);

  if (shared.length > 0) {
    return {
      kind: 'refused',
      message: `two entries deliver the same file: ${formatLogNames(shared)}`,
    };
  }

  return { kind: 'picked', entries };
}

function parseEntryNames(list: string): string[] {
  return list
    .split(',')
    .map((name) => name.replaceAll(/\s/gu, ''))
    .filter((name) => name !== '');
}

// A name can come from a caller's input, and a line that starts with `::` is a workflow command,
// so the colons go.
function formatLogNames(names: readonly string[]): string {
  return names.join(', ').replaceAll(':', ' ');
}

// A repo that takes two entries with one target gets whichever copies last, so the sync refuses
// the pair, such as `workflow-bun-pr` and `workflow-pr` in one include. A file that the repo's
// except list leaves out is no delivery, so it counts for no target.
function collectSharedTargets(entries: readonly SyncEntry[], repo: string): string[] {
  const owners = new Map<string, string[]>();

  for (const entry of entries) {
    const delivered = selectSyncFiles(entry.files, repo).filter((row) => row.action === 'copy');

    for (const target of new Set(delivered.map((row) => row.target))) {
      owners.set(target, [...(owners.get(target) ?? []), entry.name]);
    }
  }

  return [...owners]
    .filter(([, names]) => names.length > 1)
    .map(([target, names]) => `${target} from ${names.join(' and ')}`);
}
