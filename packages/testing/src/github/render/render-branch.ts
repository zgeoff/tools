import type { components } from '@octokit/openapi-types';
import type { RepoCall } from '../http/types.ts';
import { collectRequiredChecks } from '../pulls/collect-required-checks.ts';
import type { BranchRecord } from '../types.ts';
import { encodePath } from './encode-path.ts';
import { renderCommit } from './render-commit.ts';

export function renderBranch(
  call: RepoCall,
  branch: BranchRecord,
): components['schemas']['branch-with-protection'] {
  const commit = call.state.commits.get(branch.repo)?.get(branch.sha);
  const url = `${call.apiBase}/repos/${branch.repo}/branches/${encodePath(branch.name)}`;
  const contexts = [...branch.requiredChecks];
  const isProtected = collectRequiredChecks(call.state, branch.repo, branch.name).length > 0;

  if (commit === undefined) {
    throw new Error(`${branch.repo} has no commit ${branch.sha} for the branch ${branch.name}`);
  }

  return {
    name: branch.name,
    commit: renderCommit(call, commit),
    _links: { html: `${call.htmlBase}/${branch.repo}/tree/${encodePath(branch.name)}`, self: url },
    protected: isProtected,
    protection: {
      enabled: contexts.length > 0,
      required_status_checks: {
        enforcement_level: contexts.length > 0 ? 'non_admins' : 'off',
        contexts,
        checks: contexts.map((context) => ({ context, app_id: null })),
      },
    },
    protection_url: `${url}/protection`,
  };
}
