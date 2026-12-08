import { isArgsValidationError, isJsonOutputError } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import { match } from 'ts-pattern';
import { extraWordsArg, missingPositionalMessage, unknownFlagMessage } from '../constants.ts';
import type { FlagIssue, GunshiFlags } from '../types.ts';
import type { GivenFlag } from './collect-given-flags.ts';
import { formatMissingValue } from './format-missing-value.ts';
import { formatUnwantedValue } from './format-unwanted-value.ts';
import { toFlagName } from './to-flag-name.ts';

// gunshi names the argument of each value it refused in the error's `values`, by its key in the
// args, and gives the flag as typed only for some errors. The caller's own uses of the argument
// give the rest.
export function collectValidationIssues(
  validationError: AggregateError,
  flags: GunshiFlags,
  given: readonly GivenFlag[],
): FlagIssue[] {
  const errors: readonly unknown[] = validationError.errors;

  return errors.map((error) => {
    // gunshi takes `--json` for itself, and refuses it for a command that prints no JSON through it.
    if (isJsonOutputError(error) && error.code === 'err:json:not-supported') {
      return { flag: 'json', message: unknownFlagMessage };
    }

    if (!isArgsValidationError(error)) {
      const text = error instanceof Error ? error.message : String(error);

      return { message: toSentence(text) };
    }

    const name = error.values['name'];
    const rawName = error.values['rawName'];

    if (typeof name !== 'string' || name === extraWordsArg) {
      return { message: toSentence(error.message) };
    }

    const typed =
      typeof rawName === 'string' ? rawName : findUse(given, name, error.code, error.values);

    return {
      flag: typed === undefined ? kebabnize(name) : toFlagName(typed),
      message: formatRefusal(flags, name, error),
    };
  });
}

function toSentence(message: string): string {
  return message.endsWith('.') ? message : `${message}.`;
}

// gunshi names no use in the error, and keeps the last value of a flag given twice.
function findUse(
  given: readonly GivenFlag[],
  name: string,
  code: string | undefined,
  values: Readonly<Record<string, unknown>>,
): string | undefined {
  const uses = given.filter((flag) => flag.name === name);

  if (code === 'err:arg:missing-value') {
    return uses.findLast((flag) => flag.value === 'none')?.rawName;
  }

  if (values['expected'] === 'boolean') {
    return uses.findLast((flag) => flag.value === 'joined')?.rawName;
  }

  return uses.at(-1)?.rawName;
}

interface Refusal {
  code?: string | undefined;
  message: string;
  values: Readonly<Record<string, unknown>>;
}

function formatRefusal(flags: GunshiFlags, name: string, error: Refusal): string {
  const expected = error.values['expected'];
  const choices = error.values['choices'];
  const actual = error.values['actual'];
  const given = typeof actual === 'string' ? `, not \`${actual}\`` : '';

  return match(error.code)
    .with('err:arg:invalid-type', () => {
      if (expected === 'boolean') {
        return formatUnwantedValue(flags.args, name);
      }

      return typeof expected === 'string'
        ? `Give it a ${expected}${given}.`
        : toSentence(error.message);
    })
    .with('err:arg:invalid-choice', () =>
      typeof choices === 'string'
        ? `Give it one of ${choices}${given}.`
        : toSentence(error.message),
    )
    .with('err:arg:unexpected-value', () => formatUnwantedValue(flags.args, name))
    .with('err:arg:missing-value', () => formatMissingValue(flags, name))
    .with('err:arg:required-positional', () => missingPositionalMessage)
    .with('err:arg:required-option', () => 'Give this flag. The command needs it.')
    .with('err:arg:unknown-option', () => unknownFlagMessage)
    .otherwise(() => toSentence(error.message));
}
