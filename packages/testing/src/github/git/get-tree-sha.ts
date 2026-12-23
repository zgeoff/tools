import type { FakeState } from '../state/types.ts';

// The sha of the folder at the path below the tree, which the tree must hold. '' is the tree itself.
export function getTreeSHA(state: FakeState, tree: string, path: string): string {
  const names = path === '' ? [] : path.split('/');

  return names.reduce((sha, name) => state.trees.get(sha)?.get(name)?.sha ?? '', tree);
}
