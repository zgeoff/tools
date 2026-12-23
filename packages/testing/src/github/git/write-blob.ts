import type { FakeState } from '../state/types.ts';
import { buildObjectSHA } from './build-object-sha.ts';

export function writeBlob(state: FakeState, content: string | Uint8Array): string {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const sha = buildObjectSHA('blob', bytes);

  // A copy, so a caller that changes its buffer leaves the object as its sha says.
  state.blobs.set(sha, new Uint8Array(bytes));

  return sha;
}
