import type { ArgToken } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import type { GunshiArgs } from '../types.ts';
import { collectGivenFlags } from './collect-given-flags.ts';

// gunshi reads the value after a boolean flag's `=`, so `--dry-run=false` turns the flag off. A
// boolean flag takes no value here: `--no-<flag>` turns it off, and one way to say it keeps a
// command line readable.
export function collectBooleanFlagsWithValue(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly string[] {
  const given = collectGivenFlags(tokens, args)
    .filter((flag) => args[flag.name]?.type === 'boolean' && flag.value === 'joined')
    .map((flag) => kebabnize(flag.name));

  return [...new Set(given)];
}
