import { createHash } from 'node:crypto';

// The sha that git gives an object of this type and content.
export function buildObjectSHA(type: 'blob' | 'tree' | 'commit', content: Uint8Array): string {
  return createHash('sha1').update(`${type} ${content.length}\0`).update(content).digest('hex');
}
