import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import type { BranchRecord } from '../types.ts';
import { encodePath } from './encode-path.ts';
import { toNodeID } from './to-node-id.ts';

export function renderRef(call: RepoCall, branch: BranchRecord): components['schemas']['git-ref'] {
  const repoURL = `${call.apiBase}/repos/${branch.repo}`;

  return {
    ref: `refs/heads/${branch.name}`,
    node_id: toNodeID('Ref', `${branch.repo}:${branch.name}`),
    url: `${repoURL}/git/refs/heads/${encodePath(branch.name)}`,
    object: { type: 'commit', sha: branch.sha, url: `${repoURL}/git/commits/${branch.sha}` },
  };
}
