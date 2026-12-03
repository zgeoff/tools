import { hashGitBlob } from './hash-git-blob.ts';
import type { BlobReader } from './make-blob-reader.ts';
import type { EntryChange } from './types.ts';

// Reads the files that the changes write from the changes, and any other blob from the repo. A
// file the run wrote has no blob in the repo yet.
export function makeOverlayBlobReader(
  blobs: BlobReader,
  changes: readonly EntryChange[],
): BlobReader {
  const written = new Map<string, Uint8Array>();

  for (const change of changes) {
    for (const file of change.files) {
      if (file.kind === 'write') {
        written.set(hashGitBlob(file.content), file.content);
      }
    }
  }

  const readBytes = (sha: string): Promise<Uint8Array> => {
    const content = written.get(sha);

    return content === undefined ? blobs.readBytes(sha) : Promise.resolve(content);
  };

  return {
    readBytes,
    readText: async (sha) => {
      const bytes = await readBytes(sha);

      return new TextDecoder().decode(bytes);
    },
  };
}
