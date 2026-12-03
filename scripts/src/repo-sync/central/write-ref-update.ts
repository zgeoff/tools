import type { GitHubClient } from './github-client.ts';
import { runGraphQL } from './github-client.ts';

const updateRefsMutation =
  'mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }';

export interface RefUpdate {
  // The node ID of the repo.
  readonly repositoryID: string;
  readonly name: string;

  // The head the caller read; the update fails when the ref has moved.
  readonly beforeOid: string;

  // The new head, or the all-zero ID to delete the ref.
  readonly afterOid: string;
}

// Moves a ref only when it still points at the head the caller read, with a force-update.
export async function writeRefUpdate(
  client: GitHubClient,
  update: Readonly<RefUpdate>,
): Promise<void> {
  await runGraphQL(client, updateRefsMutation, {
    input: {
      repositoryId: update.repositoryID,
      refUpdates: [
        {
          name: update.name,
          beforeOid: update.beforeOid,
          afterOid: update.afterOid,
          force: true,
        },
      ],
    },
  });
}
