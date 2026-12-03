import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { readJSON } from './github-client.ts';
import type { TreeFiles } from './types.ts';

const entrySchema = z.object({
  path: z.string(),
  mode: z.string(),
  type: z.string(),
  sha: z.string(),
});

const treeSchema = z.object({
  truncated: z.boolean().default(false),
  tree: z.array(entrySchema),
});

// Reads every file of a tree in one call. A truncated answer is never read as a missing file: the
// folders are then read one by one, and a folder that is itself truncated fails the read.
export async function readTreeFiles(
  client: GitHubClient,
  repo: string,
  treeSha: string,
): Promise<TreeFiles> {
  const whole = await readJSON(
    client,
    `/repos/${repo}/git/trees/${treeSha}?recursive=1`,
    treeSchema,
  );

  if (!whole.truncated) {
    return toTreeFiles(whole.tree);
  }

  return readFolder(client, repo, { sha: treeSha, prefix: '' });
}

type TreeEntry = z.output<typeof entrySchema>;

function toTreeFiles(entries: readonly TreeEntry[]): Map<string, { sha: string; mode: string }> {
  const blobs = entries.filter((entry) => entry.type !== 'tree');

  return new Map(blobs.map((entry) => [entry.path, { sha: entry.sha, mode: entry.mode }]));
}

interface Folder {
  readonly sha: string;

  // The folder's path with a trailing slash, or empty for the root.
  readonly prefix: string;
}

async function readFolder(
  client: GitHubClient,
  repo: string,
  folder: Folder,
): Promise<Map<string, { sha: string; mode: string }>> {
  const read = await readJSON(client, `/repos/${repo}/git/trees/${folder.sha}`, treeSchema);

  if (read.truncated) {
    throw new Error(
      `the tree of ${repo} is too large to read: ${folder.prefix || '/'} is truncated`,
    );
  }

  const entries = read.tree.map((entry) => ({
    path: `${folder.prefix}${entry.path}`,
    mode: entry.mode,
    type: entry.type,
    sha: entry.sha,
  }));

  const files = toTreeFiles(entries);

  for (const entry of entries.filter((candidate) => candidate.type === 'tree')) {
    const inner = await readFolder(client, repo, { sha: entry.sha, prefix: `${entry.path}/` });

    for (const [path, file] of inner) {
      files.set(path, file);
    }
  }

  return files;
}
