import type { CollaboratorRecord, RepoRecord } from '../types.ts';
import { isSameName } from './is-same-name.ts';
import type { FakeState } from './types.ts';

// The user's role on the repo, or null for a user who has none. The owner of a repo is its admin.
export function pickRepoRole(
  state: FakeState,
  repo: RepoRecord,
  login: string,
): CollaboratorRecord['permission'] | null {
  const seeded = [...state.collaborators.values()].find(
    (collaborator) => collaborator.repo === repo.fullName && isSameName(collaborator.login, login),
  )?.permission;

  const [owner = ''] = repo.fullName.split('/');

  return seeded ?? (isSameName(owner, login) ? 'admin' : null);
}
