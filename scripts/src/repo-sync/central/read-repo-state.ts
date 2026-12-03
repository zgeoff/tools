import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { readJSON } from './github-client.ts';
import { readBranchHead } from './read-branch-head.ts';
import { readTreeFiles } from './read-tree-files.ts';
import { syncBranch } from './sync-branch.ts';
import type { RepoState } from './types.ts';

const repositorySchema = z.object({ node_id: z.string(), default_branch: z.string() });
const commitSchema = z.object({ tree: z.object({ sha: z.string() }) });

const pullRequestSchema = z.object({
  number: z.number(),
  node_id: z.string(),
  base: z.object({ ref: z.string() }),
  title: z.string(),
  body: z.string().nullable(),
  auto_merge: z.unknown().nullable(),
});

// Reads the tree of main, the sync branch and the open sync pull request through the API.
export async function readRepoState(client: GitHubClient, repo: string): Promise<RepoState> {
  const [owner = ''] = repo.split('/');

  const repository = await readJSON(client, `/repos/${repo}`, repositorySchema);

  const base = repository.default_branch;

  const baseHead = await readBranchHead(client, repo, base);

  if (baseHead === null) {
    throw new Error(`${repo} has no ${base} branch`);
  }

  const baseCommit = await readJSON(client, `/repos/${repo}/git/commits/${baseHead}`, commitSchema);
  const files = await readTreeFiles(client, repo, baseCommit.tree.sha);
  const branchHead = await readBranchHead(client, repo, syncBranch);

  const pulls = await readJSON(
    client,
    `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${syncBranch}`)}`,
    z.array(pullRequestSchema),
  );

  // A pull request of the sync branch that targets another branch says nothing about main.
  const pull = pulls.find((candidate) => candidate.base.ref === base);

  return {
    id: repository.node_id,
    base,
    baseHead,
    baseTree: baseCommit.tree.sha,
    files,
    branchHead,
    pullRequest:
      pull === undefined
        ? null
        : {
            number: pull.number,
            id: pull.node_id,
            title: pull.title,
            body: pull.body ?? '',
            hasAutoMerge: pull.auto_merge !== null,
          },
  };
}
