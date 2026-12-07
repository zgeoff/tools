import type { GunshiFlags, ParsedFlags } from '../types.ts';
import { collectBooleanFlagsWithValue } from './collect-boolean-flags-with-value.ts';
import { collectFlagsWithoutValue } from './collect-flags-without-value.ts';
import { collectRepeatedFlags } from './collect-repeated-flags.ts';

// The message for words that gunshi parsed but the flags cannot take, or undefined when they fit.
export function findFlagProblem(flags: GunshiFlags, parsed: ParsedFlags): string | undefined {
  const bareFlags = collectFlagsWithoutValue(parsed.tokens, flags.args);

  if (bareFlags.length > 0) {
    return `Give a value after ${bareFlags.join(', ')}. Write \`''\` after a flag to pass an empty value.`;
  }

  const valuedBooleans = collectBooleanFlagsWithValue(parsed.tokens, flags.args);

  if (valuedBooleans.length > 0) {
    return `${valuedBooleans.join(', ')} takes no value. Write the flag alone to turn it on, or \`--no-<flag>\` to turn it off.`;
  }

  const repeated = collectRepeatedFlags(parsed.tokens, flags.args);

  if (repeated.length > 0) {
    return `Give ${repeated.join(', ')} once. Only a flag that takes a list can repeat.`;
  }

  const both = flags.fields.find(
    (field) =>
      field.fromFile &&
      parsed.explicit[field.flag] === true &&
      parsed.explicit[`${field.flag}-file`] === true,
  );

  return both === undefined ? undefined : `Give --${both.flag} or --${both.flag}-file, not both.`;
}
