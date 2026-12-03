import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { readJSON } from './github-client.ts';

const commitSchema = z.object({ tree: z.object({ sha: z.string() }) });

export async function readCommitTree(
  client: GitHubClient,
  repo: string,
  commit: string,
): Promise<string> {
  const read = await readJSON(client, `/repos/${repo}/git/commits/${commit}`, commitSchema);

  return read.tree.sha;
}
