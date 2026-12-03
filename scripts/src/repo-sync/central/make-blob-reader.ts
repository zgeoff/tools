import { z } from 'zod';
import type { GitHubClient } from './github-client.ts';
import { readJSON } from './github-client.ts';

export interface BlobReader {
  readonly readBytes: (sha: string) => Promise<Uint8Array>;
  readonly readText: (sha: string) => Promise<string>;
}

// Reads a blob from one repo. The cache is shared by every repo of the run, since a blob ID names
// its content, so the same file is read once.
export function makeBlobReader(
  client: GitHubClient,
  repo: string,
  cache: Map<string, Promise<Uint8Array>>,
): BlobReader {
  const readBytes = (sha: string): Promise<Uint8Array> => {
    const cached = cache.get(sha);

    if (cached !== undefined) {
      return cached;
    }

    const reading = readBlobBytes(client, repo, sha, cache);

    cache.set(sha, reading);

    return reading;
  };

  return {
    readBytes,
    readText: async (sha) => {
      const bytes = await readBytes(sha);

      return new TextDecoder().decode(bytes);
    },
  };
}

const blobSchema = z.object({ content: z.string(), encoding: z.literal('base64') });

// A failed read leaves the cache, since another repo's token may succeed.
async function readBlobBytes(
  client: GitHubClient,
  repo: string,
  sha: string,
  cache: Map<string, Promise<Uint8Array>>,
): Promise<Uint8Array> {
  try {
    const blob = await readJSON(client, `/repos/${repo}/git/blobs/${sha}`, blobSchema);

    return new Uint8Array(Buffer.from(blob.content, 'base64'));
  } catch (error) {
    cache.delete(sha);
    throw error;
  }
}
