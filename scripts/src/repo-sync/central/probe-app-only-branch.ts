import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { readPages } from './github-client.ts';
import { syncBranch } from './sync-branch.ts';

const loginSchema = z.object({ login: z.string() }).nullable();
const verificationSchema = z.object({ verified: z.boolean() });

const compareCommitSchema = z.object({
  author: loginSchema,
  committer: loginSchema,
  commit: z.object({ verification: verificationSchema }),
});

const compareSchema = z.object({ commits: z.array(compareCommitSchema) });

export interface AppOnlyBranchRequest {
  readonly repo: string;
  readonly base: string;

  // The login of the App's bot, such as zgeoff-sync-bot[bot].
  readonly botLogin: string;
}

// Whether the App's bot wrote every commit that the sync branch holds beyond main. A person can
// commit under the bot's email, so each commit also needs the signature that GitHub gives a commit
// the App writes through the API.
export async function probeAppOnlyBranch(
  client: GitHubClient,
  request: Readonly<AppOnlyBranchRequest>,
): Promise<boolean> {
  const commits = await readPages(client, {
    path: `/repos/${request.repo}/compare/${request.base}...${syncBranch}`,
    schema: compareSchema,
    pickItems: (page) => page.commits,
  });

  return commits.every(
    (commit) =>
      commit.author?.login === request.botLogin &&
      commit.committer?.login === request.botLogin &&
      commit.commit.verification.verified,
  );
}
