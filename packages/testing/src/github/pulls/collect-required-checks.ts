import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';

// The checks a merge into the branch waits for, from classic protection and from branch rules.
export function collectRequiredChecks(
  state: FakeState,
  repo: string,
  branch: string,
): readonly string[] {
  const classic = state.branches.get(buildKey(repo, branch))?.requiredChecks ?? [];

  const ruled = [...state.branchRules.values()]
    .filter(
      (rule) =>
        rule.repo === repo && rule.branch === branch && rule.type === 'required_status_checks',
    )
    .flatMap((rule) => {
      const checks = rule.parameters['required_status_checks'];

      return Array.isArray(checks) ? checks.flatMap((check: unknown) => toContext(check)) : [];
    });

  return [...new Set([...classic, ...ruled])];
}

function toContext(check: unknown): readonly string[] {
  return typeof check === 'object' &&
    check !== null &&
    'context' in check &&
    typeof check.context === 'string'
    ? [check.context]
    : [];
}
