import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';

export interface RequiredCheck {
  readonly context: string;

  // The app whose check run alone meets it.
  readonly appID?: number;
}

// The checks a merge into the branch waits for, from classic protection and from branch rules.
export function collectRequiredChecks(
  state: FakeState,
  repo: string,
  branch: string,
): readonly RequiredCheck[] {
  const classic = (state.branches.get(buildKey(repo, branch))?.requiredChecks ?? []).map(
    (context) => ({ context }),
  );

  const ruled = [...state.branchRules.values()]
    .filter(
      (rule) =>
        rule.repo === repo && rule.branch === branch && rule.type === 'required_status_checks',
    )
    .flatMap((rule) => {
      const checks = rule.parameters['required_status_checks'];

      return Array.isArray(checks)
        ? checks.flatMap((check: unknown) => toRequiredCheck(check))
        : [];
    });

  const unique = new Map(
    [...classic, ...ruled].map((check: RequiredCheck) => [
      `${check.context.toLowerCase()}\0${check.appID}`,
      check,
    ]),
  );

  return [...unique.values()];
}

function toRequiredCheck(check: unknown): readonly RequiredCheck[] {
  if (
    typeof check !== 'object' ||
    check === null ||
    !('context' in check) ||
    typeof check.context !== 'string'
  ) {
    return [];
  }

  const appID = 'integration_id' in check ? check.integration_id : undefined;

  return [{ context: check.context, ...(typeof appID === 'number' && { appID }) }];
}
