import type { Call } from '../http/types.ts';
import { createUser } from '../records/create-user.ts';

// The login that GitHub ties to what the caller does: the user, or the app's bot.
export function createCallerUser(call: Pick<Call, 'caller' | 'state'>): string {
  const caller = call.caller;
  const state = call.state;

  if (caller.kind === 'user') {
    return caller.login;
  }

  const appID = caller.kind === 'installation' ? caller.installation.appID : 0;
  const slug = state.apps.get(appID)?.slug ?? 'app';

  return createUser(state, `${slug}[bot]`, 'Bot').login;
}
