import type { ArgToken } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import type { GunshiArgs } from '../types.ts';
import { collectGivenFlags } from './collect-given-flags.ts';

// gunshi keeps only the last value of a flag that takes one, so `--until-url a --until-url b` would
// drop `a` unseen. A flag that takes a list repeats; `--<flag>`, `--no-<flag>` and the short flag
// are one flag, named here without its dashes.
export function collectRepeatedFlags(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly string[] {
  const given = collectGivenFlags(tokens, args)
    .filter((flag) => args[flag.name]?.multiple !== true)
    .map((flag) => kebabnize(flag.name));

  return [...new Set(given.filter((flag, index) => given.indexOf(flag) !== index))];
}
