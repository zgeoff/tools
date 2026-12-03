import { createHash } from 'node:crypto';

// The ID that git gives a blob with this content.
export function hashGitBlob(content: Uint8Array): string {
  return createHash('sha1').update(`blob ${content.byteLength}\0`).update(content).digest('hex');
}
