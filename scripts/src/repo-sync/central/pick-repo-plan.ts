import { renderSyncPullRequestBody } from '../render-sync-pull-request-body.ts';
import { renderSyncPullRequestTitle } from '../render-sync-pull-request-title.ts';
import { buildTreeAfterChanges } from './build-tree-after-changes.ts';
import { collectBranchExtraPaths } from './collect-branch-extra-paths.ts';
import { collectWorkflowPaths } from './collect-workflow-paths.ts';
import { oldSyncStubPath } from './is-old-sync-stub.ts';
import { isSameTree } from './is-same-tree.ts';
import type { RepoChanges, RepoFacts, RepoPlan, SyncPullRequestText, TreeFiles } from './types.ts';

// Decides what the run does for a repo, from what it read. The order of the rules is the contract:
// a newer pin on main ends the run, a commit the App did not write holds the repo, a newer pin on
// the branch leaves the pull request alone, and only then do the desired files decide.
export function pickRepoPlan(facts: Readonly<RepoFacts>): RepoPlan {
  const state = facts.state;

  // A pull request needs its branch, so a pull request with none cannot be told apart from none.
  const pullRequest = state.branchHead === null ? null : state.pullRequest;

  if (facts.hasNewerPinOnMain) {
    return { kind: 'current' };
  }

  if (!facts.isAppOnly) {
    return pullRequest === null
      ? {
          kind: 'fail',
          reason:
            'the sync branch holds a commit the App did not write, and no pull request is open',
        }
      : { kind: 'held', pr: pullRequest.number };
  }

  if (facts.changes === null) {
    return { kind: 'read-changes' };
  }

  if (facts.hasNewerPinOnBranch && pullRequest !== null && facts.branchFiles !== null) {
    return pickNewerBranchPlan(facts, facts.changes, pullRequest.number, facts.branchFiles);
  }

  if (facts.changes.changes.length === 0) {
    return pullRequest === null || state.branchHead === null
      ? { kind: 'current' }
      : { kind: 'close', pr: pullRequest.number, branchHead: state.branchHead };
  }

  const text = buildPullRequestText(facts.syncSha, facts.changes);

  const isDesired =
    facts.branchFiles !== null &&
    isSameTree(facts.branchFiles, buildTreeAfterChanges(state.files, facts.changes.changes));

  if (isDesired && pullRequest !== null && state.branchHead !== null) {
    return {
      kind: 'pending',
      pullRequest,
      branchHead: state.branchHead,
      text,
      shouldEnableAutoMerge: !pullRequest.hasAutoMerge,
    };
  }

  return {
    kind: 'write',
    pullRequest,
    changes: facts.changes.changes,
    text,
    shouldDisableAutoMerge: pullRequest?.hasAutoMerge === true,
  };
}

// A branch that pins a newer commit holds files this run cannot compute, so its pull request stays
// only when the whole diff against main is a delivered file, a workflow both trees hold, or a new
// workflow that opens with the marker.
function pickNewerBranchPlan(
  facts: Readonly<RepoFacts>,
  changes: RepoChanges,
  pr: number,
  branchFiles: TreeFiles,
): RepoPlan {
  const markerLine = `# ${facts.marker}`;

  const markedPaths = [...facts.branchOnlyWorkflows]
    .filter(([, text]) => text.split('\n', 1)[0]?.trimEnd() === markerLine)
    .map(([path]) => path);

  const branchWorkflows = collectWorkflowPaths(branchFiles);

  const branchOnlyWorkflows = new Set(
    branchWorkflows.filter((path) => !facts.state.files.has(path)),
  );

  // A workflow only the branch holds needs the marker, even when the manifest lists its path.
  const delivered = [
    ...changes.changes.flatMap((change) => change.files.map((file) => file.path)),
    ...facts.deliveredPaths,
  ].filter((path) => !branchOnlyWorkflows.has(path));

  const allowed = new Set([
    ...delivered,

    // A newer sync deletes the old stub, and a branch may only remove it.
    ...(branchFiles.has(oldSyncStubPath) ? [] : [oldSyncStubPath]),
    ...branchWorkflows.filter((path) => !branchOnlyWorkflows.has(path)),
    ...markedPaths,
  ]);

  const extra = collectBranchExtraPaths(facts.state.files, branchFiles, allowed);

  return extra.length === 0
    ? { kind: 'waiting', pr }
    : {
        kind: 'fail',
        reason: `the sync pull request pins a newer commit but also changes files that no sync delivers: ${extra.join(', ')}`,
      };
}

function buildPullRequestText(syncSha: string, changes: RepoChanges): SyncPullRequestText {
  return {
    title: renderSyncPullRequestTitle(changes.listed),
    body: renderSyncPullRequestBody({ commit: syncSha, synced: changes.listed }),
  };
}
