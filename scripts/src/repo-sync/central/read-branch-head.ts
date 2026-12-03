import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { readOptionalJSON } from './github-client.ts';

const refSchema = z.object({ object: z.object({ sha: z.string() }) });

// The commit a branch points at, or null when the branch does not exist.
export async function readBranchHead(
  client: GitHubClient,
  repo: string,
  branch: string,
): Promise<string | null> {
  const ref = await readOptionalJSON(client, `/repos/${repo}/git/ref/heads/${branch}`, refSchema);

  return ref?.object.sha ?? null;
}
