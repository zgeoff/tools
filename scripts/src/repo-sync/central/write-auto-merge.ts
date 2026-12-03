import type { GitHubClient } from './github-client.ts';
import { runGraphQL } from './github-client.ts';

const enableAutoMergeMutation =
  'mutation($id: ID!, $head: GitObjectID!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: SQUASH, expectedHeadOid: $head }) { clientMutationId } }';

export interface AutoMergeRequest {
  readonly pullRequestID: string;

  // The head the run wrote, which auto-merge binds to.
  readonly head: string;
}

export type AutoMergeResult =
  | { readonly isOn: true }
  | { readonly isOn: false; readonly reason: string };

// Binds auto-merge to the head the run wrote, so a push by hand afterwards turns it off. A refusal,
// as in a repo that disallows auto-merge or has no required check, comes back as a reason.
export async function writeAutoMerge(
  client: GitHubClient,
  request: Readonly<AutoMergeRequest>,
): Promise<AutoMergeResult> {
  try {
    await runGraphQL(client, enableAutoMergeMutation, {
      id: request.pullRequestID,
      head: request.head,
    });

    return { isOn: true };
  } catch (error) {
    return { isOn: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
