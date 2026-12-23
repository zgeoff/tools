import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { RepoRecord } from '../types.ts';

// Why GitHub would refuse to delete the branch, or null when it would not.
export function pickDeleteRefusal(state: FakeState, repo: RepoRecord, name: string): string | null {
  if (!state.branches.has(buildKey(repo.fullName, name))) {
    return 'Reference does not exist';
  }

  if (name === repo.defaultBranch) {
    return 'Cannot delete the default branch';
  }

  const isProtected = [...state.branchRules.values()].some(
    (rule) => rule.type === 'deletion' && rule.repo === repo.fullName && rule.branch === name,
  );

  return isProtected ? 'Repository rule violations found\n\nCannot delete this branch' : null;
}
