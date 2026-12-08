import type { ArgToken } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import type { GunshiArgs } from '../types.ts';
import { collectGivenFlags } from './collect-given-flags.ts';

// gunshi reports a value flag with no value as a validation error, and still runs a command that
// reads the error itself. A value flag takes the word after it, an empty word included; one with an
// option or nothing after it has no value.
export function collectFlagsWithoutValue(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly string[] {
  const given = collectGivenFlags(tokens, args)
    .filter((flag) => args[flag.name]?.type !== 'boolean' && flag.value === 'none')
    .map((flag) => kebabnize(flag.name));

  return [...new Set(given)];
}
