import type { GitHubClient } from './github-client.ts';
import { probeAppOnlyBranch } from './probe-app-only-branch.ts';
import { readBranchHead } from './read-branch-head.ts';
import { syncBranch } from './sync-branch.ts';
import type { BranchWriteFacts } from './types.ts';

export interface BranchWriteRequest {
  readonly repo: string;
  readonly base: string;
  readonly botLogin: string;
  readonly expectedHead: string | null;
  readonly pr: number | null;
}

// Reads the sync branch after a write of it failed, to tell a push by hand from a failure of the
// run's own.
export async function readBranchWriteFacts(
  client: GitHubClient,
  request: Readonly<BranchWriteRequest>,
): Promise<BranchWriteFacts> {
  const currentHead = await readBranchHead(client, request.repo, syncBranch);

  const isAppOnly =
    currentHead === null || currentHead === request.expectedHead
      ? true
      : await probeAppOnlyBranch(client, request);

  return { expectedHead: request.expectedHead, currentHead, pr: request.pr, isAppOnly };
}
