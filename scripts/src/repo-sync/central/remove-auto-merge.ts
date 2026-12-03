import type { GitHubClient } from './github-client.ts';
import { runGraphQL } from './github-client.ts';

const disableAutoMergeMutation =
  'mutation($id: ID!) { disablePullRequestAutoMerge(input: { pullRequestId: $id }) { clientMutationId } }';

// GitHub keeps auto-merge on through a later push, so it goes off once the branch moves.
export async function removeAutoMerge(client: GitHubClient, pullRequestID: string): Promise<void> {
  await runGraphQL(client, disableAutoMergeMutation, { id: pullRequestID });
}
