import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { PullRecord } from '../types.ts';
import { collectRequiredChecks } from './collect-required-checks.ts';

// Why GitHub would not merge the pull request, or null when it would.
export function pickMergeRefusal(state: FakeState, pull: PullRecord): string | null {
  if (pull.state !== 'open' || !state.branches.has(buildKey(pull.repo, pull.base))) {
    return 'Pull Request is not mergeable';
  }

  if (pull.draft) {
    return 'Pull Request is still a draft';
  }

  if (pull.mergeable === false) {
    return 'Pull Request is not mergeable';
  }

  const missing = collectRequiredChecks(state, pull.repo, pull.base).find(
    (context) => !isPassed(state, pull, context),
  );

  return missing === undefined ? null : `Required status check "${missing}" is expected.`;
}

const passing = new Set(['success', 'neutral', 'skipped']);

// The newest check run and the newest status of the context on the head both pass, and there is one.
function isPassed(state: FakeState, pull: PullRecord, context: string): boolean {
  const repos = new Set([pull.repo, pull.headRepo]);

  const run = [...state.checkRuns.values()].findLast(
    (candidate) =>
      candidate.name === context && candidate.sha === pull.headSHA && repos.has(candidate.repo),
  );

  const status = [...state.statuses.values()].findLast(
    (candidate) =>
      candidate.context === context && candidate.sha === pull.headSHA && repos.has(candidate.repo),
  );

  if (run === undefined && status === undefined) {
    return false;
  }

  return (
    (run === undefined || passing.has(run.conclusion ?? '')) &&
    (status === undefined || status.state === 'success')
  );
}
