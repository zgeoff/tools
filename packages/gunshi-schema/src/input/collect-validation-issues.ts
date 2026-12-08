import { isArgsValidationError, isJsonOutputError } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import { match } from 'ts-pattern';
import { extraWordsArg, missingPositionalMessage, unknownFlagMessage } from '../constants.ts';
import type { FlagIssue, GunshiFlags } from '../types.ts';
import type { GivenFlag } from './collect-given-flags.ts';
import { formatChoices } from './format-choices.ts';
import { formatMissingValue } from './format-missing-value.ts';
import { formatUnwantedValue } from './format-unwanted-value.ts';

// gunshi names the argument of each value it refused in the error's `values`, by its key in the
// args, and gives the flag as typed, with its dashes, only for some errors. The caller's own uses
// of the argument give the rest.
export function collectValidationIssues(
  validationError: AggregateError,
  flags: GunshiFlags,
  given: readonly GivenFlag[],
): FlagIssue[] {
  const errors: readonly unknown[] = validationError.errors;

  return errors.map((error, index) => {
    // gunshi takes `--json` for itself, and refuses it for a command that prints no JSON through it.
    if (isJsonOutputError(error) && error.code === 'err:json:not-supported') {
      return { flag: '--json', message: unknownFlagMessage };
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

    const message = formatRefusal(flags, name, error);

    // A positional's name is its key in the args, which the usage line shows. An unknown flag's
    // name is the word the caller typed, which can match a positional's.
    if (error.code !== 'err:arg:unknown-option' && flags.args[name]?.type === 'positional') {
      return { positional: name, message };
    }

    const earlier = errors
      .slice(0, index)
      .filter((other) => isArgsValidationError(other) && isSameRefusal(other, error)).length;

    const typed = typeof rawName === 'string' ? rawName : findUse(given, name, error, earlier);

    return { flag: typed ?? `--${kebabnize(name)}`, message };
  });
}

function toSentence(message: string): string {
  return message.endsWith('.') ? message : `${message}.`;
}

interface Refusal {
  code?: string | undefined;
  message: string;
  values: Readonly<Record<string, unknown>>;
}

function formatRefusal(flags: GunshiFlags, name: string, error: Refusal): string {
  const expected = error.values['expected'];
  const choices = flags.args[name]?.choices;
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
      choices === undefined
        ? toSentence(error.message)
        : `Give it one of ${formatChoices(choices)}${given}.`,
    )
    .with('err:arg:unexpected-value', () => formatUnwantedValue(flags.args, name))
    .with('err:arg:missing-value', () => formatMissingValue(flags, name))
    .with('err:arg:required-positional', () => missingPositionalMessage)
    .with('err:arg:required-option', () => 'Give this flag. The command needs it.')
    .with('err:arg:unknown-option', () => unknownFlagMessage)
    .otherwise(() => toSentence(error.message));
}

function isSameRefusal(one: Refusal, other: Refusal): boolean {
  return (
    one.code === other.code &&
    one.values['name'] === other.values['name'] &&
    one.values['actual'] === other.values['actual']
  );
}

// gunshi names no use in the error. It refuses each bad use of a flag in the order typed, with the
// value it read, so a refusal belongs to the use with that value, after the uses that the same
// refusals before it took.
function findUse(
  given: readonly GivenFlag[],
  name: string,
  error: Refusal,
  earlier: number,
): string | undefined {
  const uses = given.filter((flag) => flag.name === name);
  const actual = error.values['actual'];

  const refused =
    error.code === 'err:arg:missing-value'
      ? uses.filter((flag) => flag.value === 'none')
      : uses.filter((flag) => flag.text === actual);

  return (refused[earlier] ?? uses.at(-1))?.rawName;
}
