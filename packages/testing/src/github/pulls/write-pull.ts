import { toExactOptional } from '@zgeoff/std';
import { buildKey } from '../state/build-key.ts';
import { formatTimestamp } from '../state/format-timestamp.ts';
import { toOptionalTimestamp } from '../state/to-optional-timestamp.ts';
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
    ...collectTimes(changes),
    state: nextState,
    ...(isMerged && !stored.merged && { mergedAt: toOptionalTimestamp(changes.mergedAt) ?? now }),
  };

  state.pulls.set(buildKey(stored.repo, stored.number), next);

  return readPull(state, next);
}

// The times that a change gives, each in the form the fake stores.
function collectTimes(changes: Partial<PullSeed>): Partial<PullSeed> {
  return toExactOptional({
    createdAt: toOptionalTimestamp(changes.createdAt) ?? undefined,
    updatedAt: toOptionalTimestamp(changes.updatedAt) ?? undefined,
    mergedAt: toOptionalTimestamp(changes.mergedAt),
    closedAt: toOptionalTimestamp(changes.closedAt),
  });
}
