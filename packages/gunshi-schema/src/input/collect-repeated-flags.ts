import type { ArgToken } from 'gunshi';
import type { GunshiArgs } from '../types.ts';
import { collectGivenFlags } from './collect-given-flags.ts';
import type { GivenFlag } from './collect-given-flags.ts';

// gunshi keeps only the last value of a flag that takes one, so `--until-url a --until-url b` would
// drop `a` unseen. A flag that takes a list repeats; `--<flag>`, `--no-<flag>` and the short flag
// are one flag.
export function collectRepeatedFlags(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly GivenFlag[] {
  const single = collectGivenFlags(tokens, args).filter(
    (flag) => args[flag.name]?.multiple !== true,
  );

  return single.filter(
    (flag, index) => single.findIndex((earlier) => earlier.name === flag.name) !== index,
  );
}
