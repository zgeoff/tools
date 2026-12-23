import type { components } from '@octokit/openapi-types';
import type { Call } from '../http/types.ts';
import type { AppRecord } from '../types.ts';
import { renderUser } from './render-user.ts';
import { toNodeID } from './to-node-id.ts';

export function renderIntegration(
  call: Call,
  app: AppRecord,
): components['schemas']['integration'] {
  const installation = [...call.state.installations.values()].find(
    (candidate) => candidate.appID === app.id,
  );

  return {
    id: app.id,
    slug: app.slug,
    client_id: app.clientID,
    node_id: toNodeID('App', app.id),
    owner: renderUser(call, installation?.account ?? app.slug),
    name: app.name,
    description: null,
    external_url: call.htmlBase,
    html_url: `${call.htmlBase}/apps/${app.slug}`,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    permissions: { ...installation?.permissions },
    events: [],
  };
}
