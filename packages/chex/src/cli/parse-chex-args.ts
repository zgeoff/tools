import { parseArgs } from 'node:util';
import type { CIOnlyCheck } from '../ci-only/pick-ci-only-verdict.ts';
import { ciOnlyChecks, isCIOnlyCheck } from '../ci-only/pick-ci-only-verdict.ts';
import { isPrSubcommand } from '../pr/is-pr-subcommand.ts';
import type { CheckName } from './check-names.ts';
import { checkNames, isCheckName } from './check-names.ts';

export type ChexRequest =
  | { readonly kind: 'init' }
  | { readonly kind: 'ci-plan' }
  | { readonly kind: 'ci-plan-json' }
  | { readonly kind: 'pr'; readonly args: readonly string[] }
  | {
      readonly kind: 'ci-only';
      readonly check: CIOnlyCheck;
      readonly command: readonly string[];
    }
  | {
      readonly kind: 'checks';
      readonly names: readonly CheckName[];
      readonly args: readonly string[];
    }
  | { readonly kind: 'refused'; readonly message: string };

const checksWithArgs: ReadonlySet<CheckName> = new Set([
  'prose',
  'links',
  'skill',
  'commits',
  'local-paths',
  'workflows',
  'pr-body',
]);

export const chexUsage = `usage: chex <check>... | chex <check> [args...] | chex init | chex ci-plan [--json]
       | chex ci-only <${ciOnlyChecks.join('|')}> -- command...
       | chex pr create|edit [gh pr flags...]
checks: ${checkNames.join(', ')}`;

export function parseChexArgs(argv: readonly string[]): ChexRequest {
  const [first, ...rest] = argv;

  if (first === undefined) {
    return { kind: 'refused', message: 'name a check to run' };
  }

  if (first === 'init') {
    return rest.length === 0
      ? { kind: 'init' }
      : { kind: 'refused', message: 'init takes no arguments' };
  }

  if (first === 'ci-plan') {
    if (rest.length === 1 && rest[0] === '--json') {
      return { kind: 'ci-plan-json' };
    }

    return rest.length === 0
      ? { kind: 'ci-plan' }
      : { kind: 'refused', message: 'ci-plan takes no argument but --json' };
  }

  if (first === 'pr') {
    return isPrSubcommand(rest[0])
      ? { kind: 'pr', args: rest }
      : { kind: 'refused', message: 'pr takes create or edit' };
  }

  if (first === 'ci-only') {
    return parseCIOnlyArgs(rest);
  }

  // Each check parses its own options, so the tokens only mark where the check names end.
  const tokens = parseArgs({
    args: [...argv],
    strict: false,
    allowPositionals: true,
    tokens: true,
  }).tokens;

  const firstArg = tokens.find((token) => token.kind !== 'positional' || !isCheckName(token.value));

  const names = (firstArg === undefined ? argv : argv.slice(0, firstArg.index)).filter((word) =>
    isCheckName(word),
  );

  const args = firstArg === undefined ? [] : argv.slice(firstArg.index);
  const [only, ...others] = names;

  if (only === undefined) {
    return { kind: 'refused', message: `unknown check "${first}"` };
  }

  if (args.length === 0) {
    return { kind: 'checks', names: [...new Set(names)], args };
  }

  if (others.length > 0) {
    return {
      kind: 'refused',
      message: `"${args[0]}" is no check name; arguments follow one check name alone`,
    };
  }

  if (!checksWithArgs.has(only)) {
    return { kind: 'refused', message: `${only} takes no arguments, and got "${args[0]}"` };
  }

  return { kind: 'checks', names, args };
}

function parseCIOnlyArgs(rest: readonly string[]): ChexRequest {
  const [check, separator, ...command] = rest;

  if (check === undefined || !isCIOnlyCheck(check)) {
    return { kind: 'refused', message: `ci-only takes ${ciOnlyChecks.join(' or ')}` };
  }

  return separator === '--' && command.length > 0
    ? { kind: 'ci-only', check, command }
    : { kind: 'refused', message: 'ci-only takes the command to guard after --' };
}
