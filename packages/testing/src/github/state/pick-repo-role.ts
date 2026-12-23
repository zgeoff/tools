import type { CollaboratorRecord, RepoRecord } from '../types.ts';
import { buildKey } from './build-key.ts';
import { isSameName } from './is-same-name.ts';
import type { FakeState } from './types.ts';

// The user's role on the repo, or null for a user who has none. The owner of a repo is its admin.
export function pickRepoRole(
  state: FakeState,
  repo: RepoRecord,
  login: string,
): CollaboratorRecord['permission'] | null {
  const seeded =
    state.collaborators.get(buildKey(repo.fullName, login)) ??
    [...state.collaborators.values()].find(
      (collaborator) =>
        collaborator.repo === repo.fullName && isSameName(collaborator.login, login),
    );

  const [owner = ''] = repo.fullName.split('/');

  return seeded?.permission ?? (isSameName(owner, login) ? 'admin' : null);
}
