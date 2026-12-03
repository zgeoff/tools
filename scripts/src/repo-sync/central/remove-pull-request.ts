import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { sendJSON } from './github-client.ts';

const anySchema = z.unknown();

export interface PullRequestRemoval {
  readonly repo: string;
  readonly number: number;
}

// Closes the pull request. Removing the branch is the caller's own step.
export async function removePullRequest(
  client: GitHubClient,
  request: Readonly<PullRequestRemoval>,
): Promise<void> {
  await sendJSON(
    client,
    {
      method: 'PATCH',
      path: `/repos/${request.repo}/pulls/${request.number}`,
      body: { state: 'closed' },
    },
    anySchema,
  );
}
