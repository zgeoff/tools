import { createID } from '../state/create-id.ts';
import type { FakeState } from '../state/types.ts';
import type { UserRecord, UserType } from '../types.ts';

// The user of the login, created when nothing named it before.
export function createUser(
  state: FakeState,
  login: string,
  type: UserType = pickUserType(login),
): UserRecord {
  const known = state.users.get(login);

  if (known !== undefined) {
    return known;
  }

  const user = { login, type, id: createID(state, 'user') };

  state.users.set(login, user);

  return user;
}

// GitHub ends the login of an app's account in [bot], and lets no person's login end so.
export function pickUserType(login: string): UserType {
  return login.endsWith('[bot]') ? 'Bot' : 'User';
}
