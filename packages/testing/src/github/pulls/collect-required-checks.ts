import { buildKey } from '../state/build-key.ts';
import type { FakeState } from '../state/types.ts';
import type { StatusCheckParameter } from '../types.ts';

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

  const ruled = [...state.branchRules.values()].flatMap((rule) =>
    rule.repo === repo && rule.branch === branch && rule.type === 'required_status_checks'
      ? (rule.parameters?.required_status_checks ?? []).map((check) => toRequiredCheck(check))
      : [],
  );

  const unique = new Map(
    [...classic, ...ruled].map((check: RequiredCheck) => [
      `${check.context}\0${check.appID}`,
      check,
    ]),
  );

  return [...unique.values()];
}

function toRequiredCheck(check: StatusCheckParameter): RequiredCheck {
  const appID = check.integration_id;

  return { context: check.context, ...(appID !== undefined && { appID }) };
}
