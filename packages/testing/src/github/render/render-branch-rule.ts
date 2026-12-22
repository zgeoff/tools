import type { components } from '@octokit/openapi-types';
import type { BranchRuleRecord } from '../types.ts';

export function renderBranchRule(
  record: BranchRuleRecord,
): components['schemas']['repository-rule-detailed'] {
  const { id, repo, branch: _branch, ...rule } = record;

  return { ...rule, ruleset_source_type: 'Repository', ruleset_source: repo, ruleset_id: id };
}
