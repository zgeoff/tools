import { kebabnize } from 'gunshi/utils';
import type { GunshiArgs } from '../types.ts';

// gunshi takes `--no-<flag>` only for a boolean flag that is negatable.
export function formatUnwantedValue(args: GunshiArgs, name: string): string {
  const flag = kebabnize(name);

  return args[name]?.negatable === true
    ? `It takes no value. Write \`--${flag}\` to turn it on, or \`--no-${flag}\` to turn it off.`
    : `It takes no value. Write \`--${flag}\` alone.`;
}
