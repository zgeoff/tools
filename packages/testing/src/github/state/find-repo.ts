import type { RepoRecord } from '../types.ts';
import { isSameName } from './is-same-name.ts';
import type { FakeState } from './types.ts';

export function findRepo(state: FakeState, fullName: string): RepoRecord | undefined {
  return (
    state.repos.get(fullName) ??
    [...state.repos.values()].find((repo) => isSameName(repo.fullName, fullName))
  );
}
