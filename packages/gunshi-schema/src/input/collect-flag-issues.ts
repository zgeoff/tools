import { unknownFlagMessage } from '../constants.ts';
import type { FlagIssue, GunshiFlags, ParsedFlags } from '../types.ts';
import { collectBooleanFlagsWithValue } from './collect-boolean-flags-with-value.ts';
import { collectFlagsWithoutValue } from './collect-flags-without-value.ts';
import { collectGivenFlags } from './collect-given-flags.ts';
import { collectMixedEmptyLists } from './collect-mixed-empty-lists.ts';
import { collectRepeatedFlags } from './collect-repeated-flags.ts';
import { collectValidationIssues } from './collect-validation-issues.ts';
import { formatMissingValue } from './format-missing-value.ts';
import { formatUnwantedValue } from './format-unwanted-value.ts';

// gunshi reports some of the problems the tokens show, such as a flag with no value, so a problem
// that both readers word alike counts once.
export function collectFlagIssues(flags: GunshiFlags, parsed: ParsedFlags): FlagIssue[] {
  const given = collectGivenFlags(parsed.tokens, flags.args);

  const issues: FlagIssue[] = [
    ...collectFlagsWithoutValue(parsed.tokens, flags.args).map((flag) => ({
      flag: flag.rawName,
      message: formatMissingValue(flags, flag.name),
    })),
    ...collectBooleanFlagsWithValue(parsed.tokens, flags.args).map((flag) => ({
      flag: flag.rawName,
      message: formatUnwantedValue(flags.args, flag.name),
    })),
    ...collectRepeatedFlags(parsed.tokens, flags.args).map((flag) => ({
      flag: flag.rawName,
      message: 'Give it once. Only a flag that takes a list can repeat.',
    })),
    ...collectMixedEmptyLists(flags, given).map((flag) => ({
      flag: flag.rawName,
      message: "Give `'[]'` alone. It stands for an empty list.",
    })),
    ...flags.fields.flatMap((field) => {
      const flag = given.find((candidate) => candidate.name === field.flag);

      return field.fromFile && flag !== undefined && parsed.explicit[`${field.flag}-file`] === true
        ? [
            {
              flag: flag.rawName,
              message: `Give it or --${field.flag}-file, not both.`,
            },
          ]
        : [];
    }),
    ...(hasUndeclaredJSONFlag(flags, parsed)
      ? [{ flag: '--json', message: unknownFlagMessage }]
      : []),
    ...(parsed.validationError === undefined
      ? []
      : collectValidationIssues(parsed.validationError, flags, given)),
  ];

  return issues.filter(
    (issue, index) =>
      issues.findIndex(
        (earlier) =>
          earlier.flag === issue.flag &&
          earlier.positional === issue.positional &&
          earlier.message === issue.message,
      ) === index,
  );
}

// gunshi takes `--json` for itself, and leaves its refusal of the flag out of the error when it
// refuses another flag too.
function hasUndeclaredJSONFlag(flags: GunshiFlags, parsed: ParsedFlags): boolean {
  const terminator = parsed.tokens.findIndex((token) => token.kind === 'option-terminator');
  const tokens = terminator === -1 ? parsed.tokens : parsed.tokens.slice(0, terminator);

  return (
    !Object.hasOwn(flags.args, 'json') &&
    tokens.some((token) => token.kind === 'option' && token.name === 'json')
  );
}
