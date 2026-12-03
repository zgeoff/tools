import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { sendJSON } from './github-client.ts';
import { syncBranch } from './sync-branch.ts';
import { writeRefUpdate } from './write-ref-update.ts';

const refSchema = z.unknown();

export interface SyncBranchMove {
  readonly repo: string;

  // The node ID of the repo.
  readonly repositoryID: string;
  readonly head: string;

  // The head of the branch that the run read, or null when the branch does not exist.
  readonly previousHead: string | null;
}

// Points the sync branch at the new head. An existing branch is force-updated, and the update names
// the head the run read, so a push by hand between the read and this write makes it fail.
export async function writeSyncBranch(
  client: GitHubClient,
  move: Readonly<SyncBranchMove>,
): Promise<void> {
  if (move.previousHead === null) {
    await sendJSON(
      client,
      {
        method: 'POST',
        path: `/repos/${move.repo}/git/refs`,
        body: { ref: `refs/heads/${syncBranch}`, sha: move.head },
      },
      refSchema,
    );

    return;
  }

  await writeRefUpdate(client, {
    repositoryID: move.repositoryID,
    name: `refs/heads/${syncBranch}`,
    beforeOid: move.previousHead,
    afterOid: move.head,
  });
}
