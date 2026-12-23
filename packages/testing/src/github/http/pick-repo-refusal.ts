import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { RepoRecord } from '../types.ts';
import { answerError } from './answer-error.ts';
import { answerNotFound } from './answer-not-found.ts';
import type { Caller, Permission } from './types.ts';

export interface AccessRequest {
  readonly caller: Caller;
  readonly repo: RepoRecord;
  readonly permission: Permission;
  readonly needsToken: boolean;
}

const levels = { none: 0, read: 1, write: 2, admin: 3 } as const;

// The answer that refuses the caller, or null when the caller may go on.
export function pickRepoRefusal(state: FakeState, request: AccessRequest): Response | null {
  const caller = request.caller;
  const repo = request.repo;
  const permission = request.permission;

  if (caller.kind === 'app') {
    return answerError(401, 'Bad credentials');
  }

  if (caller.kind === 'anonymous' && (request.needsToken || permission.level === 'write')) {
    return answerError(401, 'Requires authentication');
  }

  const granted = pickHigherLevel(
    listNames(permission).map((name) => pickGrantedLevel(state, caller, repo, name)),
  );

  // Anyone reads a public repo, whatever the token may do elsewhere.
  if (!repo.private && permission.level === 'read') {
    return null;
  }

  if (granted === null) {
    return repo.private ? answerNotFound() : answerForbidden(permission);
  }

  return levels[granted] >= levels[permission.level] ? null : answerForbidden(permission);
}

// The highest of the levels, or null when none of them reaches the repo.
function pickHigherLevel(
  granted: readonly (keyof typeof levels | null)[],
): keyof typeof levels | null {
  const [first = null, ...rest] = granted;

  return rest.reduce(
    (highest, level) =>
      level !== null && (highest === null || levels[level] > levels[highest]) ? level : highest,
    first,
  );
}

function listNames(permission: Permission): readonly string[] {
  return [permission.name, ...(permission.orName === undefined ? [] : [permission.orName])];
}

const userLevels = {
  none: 'none',
  read: 'read',
  triage: 'read',
  write: 'write',
  maintain: 'write',
  admin: 'admin',
} as const;

// null when the caller has no access to the repo at all.
function pickGrantedLevel(
  state: FakeState,
  caller: Caller,
  repo: RepoRecord,
  name: string,
): keyof typeof levels | null {
  if (caller.kind === 'installation') {
    if (!caller.repos.has(repo.fullName)) {
      return null;
    }

    // Every installation reads metadata.
    return caller.permissions[name] ?? (name === 'metadata' ? 'read' : 'none');
  }

  if (caller.kind === 'user') {
    const collaborator = state.collaborators.get(buildKey(repo.fullName, caller.login));
    const level = userLevels[collaborator?.permission ?? 'none'];

    return level === 'none' ? null : level;
  }

  return null;
}

// The header lists each set that opens the route, apart from the others by a semicolon.
function answerForbidden(permission: Permission): Response {
  const names = listNames(permission);

  return answerError(403, 'Resource not accessible by integration', {
    'x-accepted-github-permissions': names.map((name) => `${name}=${permission.level}`).join('; '),
  });
}
