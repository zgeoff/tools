import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { sendJSON } from './github-client.ts';
import { syncBranch } from './sync-branch.ts';
import type { OpenedPullRequest, SyncPullRequestText } from './types.ts';

const createdSchema = z.object({ number: z.number(), node_id: z.string() });

export interface PullRequestRequest {
  readonly repo: string;
  readonly base: string;
  readonly text: SyncPullRequestText;
}

export async function writePullRequest(
  client: GitHubClient,
  request: Readonly<PullRequestRequest>,
): Promise<OpenedPullRequest> {
  const created = await sendJSON(
    client,
    {
      method: 'POST',
      path: `/repos/${request.repo}/pulls`,
      body: {
        title: request.text.title,
        body: request.text.body,
        head: syncBranch,
        base: request.base,
      },
    },
    createdSchema,
  );

  return { number: created.number, id: created.node_id };
}
