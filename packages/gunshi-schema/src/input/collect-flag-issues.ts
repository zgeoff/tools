import type { FlagIssue, GunshiFlags, ParsedFlags } from '../types.ts';
import { collectBooleanFlagsWithValue } from './collect-boolean-flags-with-value.ts';
import { collectFlagsWithoutValue } from './collect-flags-without-value.ts';
import { collectRepeatedFlags } from './collect-repeated-flags.ts';

// The issues of the first kind of problem the command line has, one per flag.
export function collectFlagIssues(flags: GunshiFlags, parsed: ParsedFlags): FlagIssue[] {
  const bareFlags = collectFlagsWithoutValue(parsed.tokens, flags.args);

  if (bareFlags.length > 0) {
    return bareFlags.map((flag) => ({
      flag,
      message: "Give it a value. Write `''` after it to pass an empty value.",
    }));
  }

  const valuedBooleans = collectBooleanFlagsWithValue(parsed.tokens, flags.args);

  if (valuedBooleans.length > 0) {
    return valuedBooleans.map((flag) => ({
      flag,
      message:
        'It takes no value. Write the flag alone to turn it on, or `--no-<flag>` to turn it off.',
    }));
  }

  const repeated = collectRepeatedFlags(parsed.tokens, flags.args);

  if (repeated.length > 0) {
    return repeated.map((flag) => ({
      flag,
      message: 'Give it once. Only a flag that takes a list can repeat.',
    }));
  }

  return flags.fields
    .filter(
      (field) =>
        field.fromFile &&
        parsed.explicit[field.flag] === true &&
        parsed.explicit[`${field.flag}-file`] === true,
    )
    .map((field) => ({
      flag: field.flag,
      message: `Give it or --${field.flag}-file, not both.`,
    }));
}
