export const ciOnlyChecks = ['lint', 'typecheck'] as const;

export type CIOnlyCheck = (typeof ciOnlyChecks)[number];

export function isCIOnlyCheck(value: string): value is CIOnlyCheck {
  return ciOnlyChecks.some((check) => check === value);
}

export interface CIOnlyVerdictInput {
  readonly check: CIOnlyCheck;
  readonly env: Readonly<Record<string, string | undefined>>;

  // The arguments the caller typed after the script name, which bun run appends to the script.
  readonly extraArgs: readonly string[];

  // True when the script runs from a workspace package rather than the repo root.
  readonly isInPackage: boolean;

  // False for a gate with no command, which never sees the caller's arguments, so its message
  // cannot point at a scoped run with them.
  readonly hasCommand: boolean;
}

export type CIOnlyVerdict =
  | { readonly kind: 'allow' }
  | { readonly kind: 'refuse'; readonly message: string };

const overrideVariable = 'CHEX_ALLOW_CI_ONLY';

// Lets a script run in CI, with the override, from inside one package, and with a scope: files or
// folders for lint, a package filter for typecheck. It refuses every other run.
export function pickCIOnlyVerdict(input: Readonly<CIOnlyVerdictInput>): CIOnlyVerdict {
  const ci = input.env['CI'];

  if (ci !== undefined && ci !== '' && ci !== '0' && ci !== 'false') {
    return { kind: 'allow' };
  }

  if (input.env[overrideVariable] === '1') {
    return { kind: 'allow' };
  }

  if (input.isInPackage || isScoped(input.check, input.extraArgs)) {
    return { kind: 'allow' };
  }

  return { kind: 'refuse', message: buildRefusal(input.check, input.hasCommand) };
}

function isScoped(check: CIOnlyCheck, extraArgs: readonly string[]): boolean {
  if (check === 'typecheck') {
    return extraArgs.some((arg) => /^(?:--filter|-F)(?:=|$)/u.test(arg));
  }

  return extraArgs.some((arg) => !arg.startsWith('-') && arg !== '.' && arg !== './');
}

function buildRefusal(check: CIOnlyCheck, hasCommand: boolean): string {
  const checked = check === 'lint' ? 'the files you changed' : 'the packages you changed';
  const instead = pickScopedAdvice(check, hasCommand);

  return `${check} runs on the whole repo only in CI and the push hook, which checks ${checked}. Push, or ${instead}. To run it here anyway, set ${overrideVariable}=1.`;
}

function pickScopedAdvice(check: CIOnlyCheck, hasCommand: boolean): string {
  if (!hasCommand) {
    return check === 'lint'
      ? 'lint from inside one package'
      : 'check one package by running the script from its folder';
  }

  return check === 'lint'
    ? 'lint named files with `bun run lint <file>...`'
    : 'check one package with `bun run typecheck --filter <package>`';
}
