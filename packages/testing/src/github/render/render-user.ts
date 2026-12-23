import type { components } from '@octokit/openapi-types';
import type { Call } from '../http/types.ts';
import { toNodeID } from './to-node-id.ts';

export function renderUser(call: Call, login: string): components['schemas']['simple-user'] {
  const user = call.state.users.get(login);
  const id = user?.id ?? 0;
  const url = `${call.apiBase}/users/${login}`;

  return {
    login,
    id,
    node_id: toNodeID('User', id),
    avatar_url: `${call.htmlBase}/avatars/${login}`,
    gravatar_id: '',
    url,
    html_url: `${call.htmlBase}/${login}`,
    followers_url: `${url}/followers`,
    following_url: `${url}/following{/other_user}`,
    gists_url: `${url}/gists{/gist_id}`,
    starred_url: `${url}/starred{/owner}{/repo}`,
    subscriptions_url: `${url}/subscriptions`,
    organizations_url: `${url}/orgs`,
    repos_url: `${url}/repos`,
    events_url: `${url}/events{/privacy}`,
    received_events_url: `${url}/received_events`,
    type: user?.type ?? 'User',
    site_admin: false,
  };
}
