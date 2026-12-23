import type { FakeState } from '../state/types.ts';
import { submoduleMode } from './constants.ts';

// The shas of the trees and blobs that the repo holds: those its commits reach, and those posted
// to it. The fake keeps the objects of every repo in one store.
export function collectRepoObjects(state: FakeState, repo: string): ReadonlySet<string> {
  const held = new Set([
    ...[...(state.commits.get(repo)?.values() ?? [])].map((commit) => commit.tree),
    ...(state.uploads.get(repo) ?? []),
  ]);

  // A set's iterator also visits what is added while it runs.
  for (const sha of held) {
    for (const entry of state.trees.get(sha)?.values() ?? []) {
      // A submodule's sha names a commit of another repo.
      if (entry.mode !== submoduleMode) {
        held.add(entry.sha);
      }
    }
  }

  return held;
}
