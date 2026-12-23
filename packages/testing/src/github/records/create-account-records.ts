import { createID } from '../state/create-id.ts';
import type { FakeState } from '../state/types.ts';
import type { FakeGitHubRecords } from '../types.ts';
import { addRecord } from './add-record.ts';
import { createRecords } from './create-records.ts';
import { createUser, pickUserType } from './create-user.ts';
import { testPrivateKey } from './test-private-key.ts';

export function createAccountRecords(
  state: FakeState,
): Pick<FakeGitHubRecords, 'apps' | 'users' | 'installations' | 'tokens'> {
  const apps: FakeGitHubRecords['apps'] = createRecords({
    label: 'app',
    readAll: () => [...state.apps.values()],
    read: (id) => state.apps.get(id),
    add: (input) => {
      const id = createID(state, 'app', input.id);
      const slug = input.slug ?? `app-${id}`;

      return addRecord(
        state.apps,
        id,
        {
          clientID: `Iv1.app${id}`,
          name: slug,
          privateKey: testPrivateKey,
          ...input,
          slug,
          id,
        },
        'app',
      );
    },
    change: (current, changes) => {
      const next = { ...current, ...changes, id: current.id };

      state.apps.set(current.id, next);

      return next;
    },
  });

  const users: FakeGitHubRecords['users'] = createRecords({
    label: 'user',
    readAll: () => [...state.users.values()],
    read: (login) => state.users.get(login),
    add: (input) => {
      const id = createID(state, 'user', input.id);

      return addRecord(
        state.users,
        input.login,
        { type: pickUserType(input.login), ...input, id },
        'user',
      );
    },
    change: (current, changes) => {
      const next = { ...current, ...changes, login: current.login };

      createID(state, 'user', next.id);

      state.users.set(current.login, next);

      return next;
    },
  });

  return {
    apps,
    users,
    installations: createInstallationRecords(state),
    tokens: createTokenRecords(state),
  };
}

function createInstallationRecords(state: FakeState): FakeGitHubRecords['installations'] {
  return createRecords({
    label: 'installation',
    readAll: () => [...state.installations.values()],
    read: (id) => state.installations.get(id),
    add: (input) => {
      const repos = input.repos ?? 'all';
      const account = input.account ?? (repos === 'all' ? undefined : repos[0]?.split('/')[0]);

      if (account === undefined) {
        throw new Error('an installation needs an account, or a repo whose owner is the account');
      }

      createUser(state, account);

      const id = createID(state, 'installation', input.id);
      const defaults = { permissions: {}, tokens: [] };
      const value = { ...defaults, ...input, repos, account, id };

      return addRecord(state.installations, id, value, 'installation');
    },
    change: (current, changes) => {
      const next = { ...current, ...changes, id: current.id };

      state.installations.set(current.id, next);

      return next;
    },
  });
}

function createTokenRecords(state: FakeState): FakeGitHubRecords['tokens'] {
  return createRecords({
    label: 'token',
    readAll: () => [...state.tokens.values()],
    read: (token) => state.tokens.get(token),
    add: (input) => {
      if ((input.user === undefined) === (input.installationID === undefined)) {
        throw new Error('a token needs a user or an installationID, and not both');
      }

      if (input.user !== undefined) {
        createUser(state, input.user);
      }

      const prefix = input.user === undefined ? 'ghs' : 'ghp';
      const token = input.token ?? `${prefix}_${createID(state, 'token')}`;

      return addRecord(state.tokens, token, { ...input, token }, 'token');
    },
    change: (current, changes) => {
      const next = { ...current, ...changes, token: current.token };

      state.tokens.set(current.token, next);

      return next;
    },
  });
}
