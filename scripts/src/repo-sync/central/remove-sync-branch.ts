import type { GitHubClient } from './github-client.ts';
import { syncBranch } from './sync-branch.ts';
import { writeRefUpdate } from './write-ref-update.ts';

const zeroOid = '0000000000000000000000000000000000000000';

export interface SyncBranchRemoval {
  // The node ID of the repo.
  readonly repositoryID: string;

  // The head the run read, so a push by hand since then makes the removal fail.
  readonly head: string;
}

// Deletes the sync branch only while it still points at the head the run read. GitHub closes the
// pull request of a branch that goes.
export function removeSyncBranch(
  client: GitHubClient,
  removal: Readonly<SyncBranchRemoval>,
): Promise<void> {
  return writeRefUpdate(client, {
    repositoryID: removal.repositoryID,
    name: `refs/heads/${syncBranch}`,
    beforeOid: removal.head,
    afterOid: zeroOid,
  });
}
