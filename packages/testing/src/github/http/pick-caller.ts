import type { FakeState } from '../state/types.ts';
import type { FakePermissions, InstallationRecord, TokenRecord } from '../types.ts';
import { answerError } from './answer-error.ts';
import { pickApp } from './pick-app.ts';
import type { Caller } from './types.ts';

export type PickedCaller =
  | { readonly isValid: true; readonly caller: Caller }
  | { readonly isValid: false; readonly refusal: Response };

export function pickCaller(state: FakeState, authorization: string | null): PickedCaller {
  if (authorization === null) {
    return { isValid: true, caller: { kind: 'anonymous' } };
  }

  const value = /^(?:bearer|token)\s+(?<value>\S+)$/iu.exec(authorization)?.groups?.['value'] ?? '';
  const token = state.tokens.get(value);

  if (token !== undefined) {
    return pickTokenCaller(state, token);
  }

  if (value.split('.').length !== 3) {
    return { isValid: false, refusal: answerError(401, 'Bad credentials') };
  }

  const picked = pickApp(state, value);

  return picked.isValid
    ? { isValid: true, caller: { kind: 'app', appID: picked.app.id } }
    : { isValid: false, refusal: answerError(401, picked.message) };
}

function pickTokenCaller(state: FakeState, token: TokenRecord): PickedCaller {
  const refusal = { isValid: false, refusal: answerError(401, 'Bad credentials') } as const;
  const expiresAt = token.expiresAt;
  const user = token.user;

  if (expiresAt !== undefined && Date.parse(expiresAt) <= state.settings.now()) {
    return refusal;
  }

  if (user !== undefined) {
    return { isValid: true, caller: { kind: 'user', login: user } };
  }

  const installation = state.installations.get(token.installationID ?? 0);

  if (installation === undefined) {
    return refusal;
  }

  const reachable = collectInstallationRepos(state, installation);

  return {
    isValid: true,
    caller: {
      kind: 'installation',
      installation,
      repos: new Set(reachable.filter((name) => token.repos?.includes(name) ?? true)),
      permissions:
        token.permissions === undefined
          ? installation.permissions
          : collectNarrowed(token.permissions, installation.permissions),
    },
  };
}

const levels = { read: 1, write: 2, admin: 3 } as const;

// Each permission of the token at no higher a level than the installation holds it.
function collectNarrowed(wanted: FakePermissions, granted: FakePermissions): FakePermissions {
  return Object.fromEntries(
    Object.entries(wanted).flatMap(([name, level]) => {
      const held = granted[name] ?? (name === 'metadata' ? 'read' : undefined);

      return held === undefined ? [] : [[name, levels[level] <= levels[held] ? level : held]];
    }),
  );
}

// The full names of the repos the app is installed on.
export function collectInstallationRepos(
  state: FakeState,
  installation: InstallationRecord,
): readonly string[] {
  if (installation.repos !== 'all') {
    return installation.repos;
  }

  return [...state.repos.keys()].filter((name) => name.startsWith(`${installation.account}/`));
}
