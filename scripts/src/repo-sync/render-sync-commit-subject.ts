import type { SyncEntry } from './parse-sync-entries.ts';

export function renderSyncCommitSubject(entry: SyncEntry): string {
  return `chore: sync ${entry.name} from zgeoff/tools`;
}
