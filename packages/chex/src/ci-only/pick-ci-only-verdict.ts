import { overrideVariable } from './is-ci-only-allowed.ts';

export const ciOnlyChecks = ['lint', 'typecheck'] as const;

export type CIOnlyCheck = (typeof ciOnlyChecks)[number];

export function isCIOnlyCheck(value: string): value is CIOnlyCheck {
  return ciOnlyChecks.some((check) => check === value);
}

export interface CIOnlyVerdictInput {
  readonly check: CIOnlyCheck;

  // True when the script runs from a workspace package rather than the workspace root.
  readonly isInPackage: boolean;

  // True when the caller's arguments name files or folders inside the script's folder for lint,
  // or workspace packages for typecheck.
  readonly isScoped: boolean;

  // True when the caller's arguments reach chex, so a scope the caller types can be seen. False for
  // a chained script, where bun appends them to a later command.
  readonly canSeeArgs: boolean;
}

export type CIOnlyVerdict =
  | { readonly kind: 'allow' }
  | { readonly kind: 'refuse'; readonly message: string };

// The verdict for a run that CI and the override did not already let through. It allows a run from
// inside one package or with a scope, and refuses every other run.
export function pickCIOnlyVerdict(input: Readonly<CIOnlyVerdictInput>): CIOnlyVerdict {
  if (input.isInPackage || input.isScoped) {
    return { kind: 'allow' };
  }

  return { kind: 'refuse', message: buildRefusal(input) };
}

function buildRefusal(input: Readonly<CIOnlyVerdictInput>): string {
  const checked = input.check === 'lint' ? 'the files you changed' : 'the packages you changed';

  return `${input.check} runs on the whole repo only in CI and the push hook, which checks ${checked}. Push, or ${pickInstead(input)}. To run it here anyway, set ${overrideVariable}=1.`;
}

function pickInstead(input: Readonly<CIOnlyVerdictInput>): string {
  if (input.check === 'lint') {
    return input.canSeeArgs
      ? 'lint named files with `bun run lint <file>...`'
      : 'lint named files with `bun x oxlint <file>...`';
  }

  return input.canSeeArgs
    ? 'check one package with `bun run typecheck --filter <package>`'
    : "check one package by running `bun run typecheck` in that package's folder";
}
