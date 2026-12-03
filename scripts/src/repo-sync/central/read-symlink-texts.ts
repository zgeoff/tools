import type { BlobReader } from './make-blob-reader.ts';
import type { TreeFiles } from './types.ts';

// The text of each symlink of the tree, which is the path it links to.
export async function readSymlinkTexts(
  files: TreeFiles,
  blobs: BlobReader,
): Promise<Map<string, string>> {
  const links = new Map<string, string>();

  for (const [path, file] of files) {
    if (file.mode === '120000') {
      const text = await blobs.readText(file.sha);

      links.set(path, text);
    }
  }

  return links;
}
