import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { sendJSON } from './github-client.ts';
import type { EntryChange } from './types.ts';

const shaSchema = z.object({ sha: z.string() });

export interface SyncCommitsRequest {
  readonly repo: string;

  // The head and tree of main, which the first commit builds on.
  readonly baseHead: string;
  readonly baseTree: string;
  readonly changes: readonly EntryChange[];
}

// Writes one commit per change, each on the one before, through the Git Data API, and returns the
// head. Nothing points at the commits until the caller moves the branch.
export async function writeSyncCommits(
  client: GitHubClient,
  request: Readonly<SyncCommitsRequest>,
): Promise<string> {
  let head = request.baseHead;
  let tree = request.baseTree;

  for (const change of request.changes) {
    const entries = await writeTreeEntries(client, request.repo, change);

    const written = await sendJSON(
      client,
      {
        method: 'POST',
        path: `/repos/${request.repo}/git/trees`,
        body: { base_tree: tree, tree: entries },
      },
      shaSchema,
    );

    const commit = await sendJSON(
      client,
      {
        method: 'POST',
        path: `/repos/${request.repo}/git/commits`,
        body: { message: change.subject, tree: written.sha, parents: [head] },
      },
      shaSchema,
    );

    tree = written.sha;
    head = commit.sha;
  }

  return head;
}

interface TreeEntry {
  readonly path: string;
  readonly mode: string;
  readonly type: 'blob';
  readonly sha: string | null;
}

async function writeTreeEntries(
  client: GitHubClient,
  repo: string,
  change: EntryChange,
): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];

  for (const file of change.files) {
    if (file.kind === 'remove') {
      entries.push({ path: file.path, mode: '100644', type: 'blob', sha: null });
      continue;
    }

    const blob = await sendJSON(
      client,
      {
        method: 'POST',
        path: `/repos/${repo}/git/blobs`,
        body: { content: Buffer.from(file.content).toString('base64'), encoding: 'base64' },
      },
      shaSchema,
    );

    entries.push({ path: file.path, mode: file.mode, type: 'blob', sha: blob.sha });
  }

  return entries;
}
