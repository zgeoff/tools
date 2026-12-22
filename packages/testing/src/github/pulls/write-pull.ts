import { buildKey } from '../state/build-key.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
import type { FakeState, StoredPull } from '../state/types.ts';
import type { PullRecord, PullSeed } from '../types.ts';
import { readPull } from './read-pull.ts';

// Applies the changes. A pull request that closes keeps the head and base it had at that moment.
export function writePull(
  state: FakeState,
  stored: StoredPull,
  changes: Partial<Omit<PullSeed, 'files' | 'repo' | 'number'>> & { readonly headSHA?: string },
): PullRecord {
  const now = formatTimestamp(state.settings.now());
  const current = readPull(state, stored);
  const isMerged = changes.merged ?? stored.merged;
  const nextState = isMerged ? 'closed' : (changes.state ?? stored.state);
  const isClosing = stored.state === 'open' && nextState === 'closed';
  const isReopening = stored.state === 'closed' && nextState === 'open';

  const next: StoredPull = {
    ...stored,
    updatedAt: now,
    ...(isClosing && { headSHA: current.headSHA, baseSHA: current.baseSHA, closedAt: now }),
    ...(isReopening && { baseSHA: null, closedAt: null }),
    ...changes,
    state: nextState,
    ...(isMerged && !stored.merged && { mergedAt: changes.mergedAt ?? now }),
  };

  state.pulls.set(buildKey(stored.repo, stored.number), next);

  return readPull(state, next);
}
