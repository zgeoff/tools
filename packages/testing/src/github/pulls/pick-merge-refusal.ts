import { buildKey } from '../state/build-key.ts';
import { collectOldestFirst } from '../state/collect-oldest-first.ts';
import { collectOldestRuns } from '../state/collect-oldest-runs.ts';
import { isSameName } from '../state/is-same-name.ts';
import type { FakeState } from '../state/types.ts';
import type { PullRecord } from '../types.ts';
import { collectMergedHead } from './collect-merged-head.ts';
import { collectPullCommits } from './collect-pull-commits.ts';
import { collectRebase } from './collect-rebase.ts';
import { collectRequiredChecks } from './collect-required-checks.ts';
import type { RequiredCheck } from './collect-required-checks.ts';
import type { Merge } from './write-merge.ts';

// Why GitHub would not merge the pull request by the method, or null when it would.
export function pickMergeRefusal(
  state: FakeState,
  pull: PullRecord,
  method: Merge['method'],
): string | null {
  const base = state.branches.get(buildKey(pull.repo, pull.base));

  if (pull.state !== 'open' || base === undefined) {
    return 'Pull Request is not mergeable';
  }

  if (pull.draft) {
    return 'Pull Request is still a draft';
  }

  // A seed can make the pull request say it is mergeable, so the commits are asked too.
  const commits = collectPullCommits(state, pull);
  const merged = collectMergedHead(state, commits, base.sha, pull.headSHA);

  if (pull.mergeable === false || merged === null || merged.conflicts.length > 0) {
    return 'Pull Request is not mergeable';
  }

  const missing = collectRequiredChecks(state, pull.repo, pull.base).find(
    (check) => !isPassed(state, pull, check),
  );

  if (missing !== undefined) {
    return `Required status check "${missing.context}" is expected.`;
  }

  return method === 'rebase' && !collectRebase(state, commits, base.sha, pull.headSHA).isClean
    ? "This branch can't be rebased"
    : null;
}

const passing = new Set(['success', 'neutral', 'skipped']);

// The newest check run and the newest status of the context on the head both pass, and there is one.
// A check that names an app is met by that app's check run alone: a status names no app.
function isPassed(state: FakeState, pull: PullRecord, check: RequiredCheck): boolean {
  const repos = new Set([pull.repo, pull.headRepo]);

  const appID = check.appID;

  const run = collectOldestRuns(state.checkRuns.values()).findLast(
    (candidate) =>
      candidate.name === check.context &&
      (appID === undefined || candidate.appID === appID) &&
      candidate.sha === pull.headSHA &&
      repos.has(candidate.repo),
  );

  const status =
    appID === undefined
      ? collectOldestFirst(state.statuses.values(), (candidate) => candidate.createdAt).findLast(
          (candidate) =>
            isSameName(candidate.context, check.context) &&
            candidate.sha === pull.headSHA &&
            repos.has(candidate.repo),
        )
      : undefined;

  if (run === undefined && status === undefined) {
    return false;
  }

  return (
    (run === undefined || passing.has(run.conclusion ?? '')) &&
    (status === undefined || status.state === 'success')
  );
}
