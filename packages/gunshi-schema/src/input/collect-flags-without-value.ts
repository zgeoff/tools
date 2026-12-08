import type { ArgToken } from 'gunshi';
import type { GunshiArgs } from '../types.ts';
import { collectGivenFlags } from './collect-given-flags.ts';
import type { GivenFlag } from './collect-given-flags.ts';

// gunshi reports a value flag with no value as a validation error, and still runs a command that
// reads the error itself. A value flag takes the word after it, an empty word included; one with an
// option or nothing after it has no value.
export function collectFlagsWithoutValue(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly GivenFlag[] {
  return collectGivenFlags(tokens, args).filter(
    (flag) => args[flag.name]?.type !== 'boolean' && flag.value === 'none',
  );
}
