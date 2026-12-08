import type { ArgToken } from 'gunshi';
import type { GunshiArgs } from '../types.ts';
import { collectGivenFlags } from './collect-given-flags.ts';
import type { GivenFlag } from './collect-given-flags.ts';

// gunshi reads the value after a boolean flag's `=`, so `--dry-run=false` turns the flag off. A
// boolean flag takes no value here: `--no-<flag>` turns it off, and one way to say it keeps a
// command line readable.
export function collectBooleanFlagsWithValue(
  tokens: readonly ArgToken[],
  args: GunshiArgs,
): readonly GivenFlag[] {
  return collectGivenFlags(tokens, args).filter(
    (flag) => args[flag.name]?.type === 'boolean' && flag.value === 'joined',
  );
}
