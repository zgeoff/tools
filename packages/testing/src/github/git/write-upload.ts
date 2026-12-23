import type { FakeState } from '../state/types.ts';

// Records that the repo holds a tree or blob that no commit of it reaches yet.
export function writeUpload(state: FakeState, repo: string, sha: string): void {
  const uploads = state.uploads.get(repo) ?? new Set<string>();

  uploads.add(sha);
  state.uploads.set(repo, uploads);
}
