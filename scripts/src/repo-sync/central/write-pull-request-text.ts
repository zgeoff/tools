import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { sendJSON } from './github-client.ts';
import type { PullRequestState, SyncPullRequestText } from './types.ts';

const anySchema = z.unknown();

export interface PullRequestTextRequest {
  readonly repo: string;
  readonly pullRequest: PullRequestState;
  readonly text: SyncPullRequestText;
}

// Rewrites the title and body of an open pull request when they differ.
export async function writePullRequestText(
  client: GitHubClient,
  request: Readonly<PullRequestTextRequest>,
): Promise<void> {
  const current = request.pullRequest;

  if (current.title === request.text.title && current.body === request.text.body) {
    return;
  }

  await sendJSON(
    client,
    {
      method: 'PATCH',
      path: `/repos/${request.repo}/pulls/${current.number}`,
      body: { title: request.text.title, body: request.text.body },
    },
    anySchema,
  );
}
