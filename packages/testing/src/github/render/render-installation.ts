import type { components } from '@octokit/openapi-types';
import type { Call } from '../http/types.ts';
import type { InstallationRecord } from '../types.ts';
import { renderUser } from './render-user.ts';

export function renderInstallation(
  call: Call,
  installation: InstallationRecord,
): components['schemas']['installation'] {
  const account = renderUser(call, installation.account);

  return {
    id: installation.id,
    account,
    repository_selection: installation.repos === 'all' ? 'all' : 'selected',
    access_tokens_url: `${call.apiBase}/app/installations/${installation.id}/access_tokens`,
    repositories_url: `${call.apiBase}/installation/repositories`,
    html_url: `${call.htmlBase}/settings/installations/${installation.id}`,
    app_id: installation.appID,
    app_slug: call.state.apps.get(installation.appID)?.slug ?? '',
    target_id: Number(account.id),
    target_type: account.type,
    permissions: { ...installation.permissions },
    events: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    single_file_name: null,
    suspended_by: null,
    suspended_at: null,
  };
}
