import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import { encodePath } from './encode-path.ts';
import { toNodeID } from './to-node-id.ts';

export interface NamedRef {
  readonly kind: 'heads' | 'tags';
  readonly repo: string;
  readonly name: string;
  readonly sha: string;
}

export function renderRef(call: RepoCall, ref: NamedRef): components['schemas']['git-ref'] {
  const repoURL = `${call.apiBase}/repos/${ref.repo}`;
  const path = `${ref.kind}/${ref.name}`;

  return {
    ref: `refs/${path}`,
    node_id: toNodeID('Ref', `${ref.repo}:refs/${path}`),
    url: `${repoURL}/git/refs/${ref.kind}/${encodePath(ref.name)}`,
    object: { type: 'commit', sha: ref.sha, url: `${repoURL}/git/commits/${ref.sha}` },
  };
}
