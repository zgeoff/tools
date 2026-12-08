import { isArgsValidationError } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import { match } from 'ts-pattern';
import { extraWordsArg, missingPositionalMessage, missingValueMessage } from '../constants.ts';
import type { FlagIssue } from '../types.ts';

// gunshi names the argument of each value it refused in the error's `values`. An error that names
// none gives an issue with no flag.
export function collectValidationIssues(validationError: AggregateError): FlagIssue[] {
  const errors: readonly unknown[] = validationError.errors;

  return errors.map((error) => {
    if (!isArgsValidationError(error)) {
      const text = error instanceof Error ? error.message : String(error);

      return { message: toSentence(text) };
    }

    const name = error.values['name'];
    const rawName = error.values['rawName'];

    if (typeof name !== 'string' || name === extraWordsArg) {
      return { message: toSentence(error.message) };
    }

    // An undeclared flag has no schema to name it, so its name is the one the caller typed.
    const flag =
      error.code === 'err:arg:unknown-option' && typeof rawName === 'string'
        ? rawName.replace(/^-+/v, '')
        : kebabnize(name);

    return { flag, message: formatRefusal(error.code, error.values, error.message) };
  });
}

function toSentence(message: string): string {
  return message.endsWith('.') ? message : `${message}.`;
}

function formatRefusal(
  code: string | undefined,
  values: Readonly<Record<string, unknown>>,
  message: string,
): string {
  const expected = values['expected'];
  const choices = values['choices'];
  const actual = values['actual'];
  const given = typeof actual === 'string' ? `, not \`${actual}\`` : '';

  return match(code)
    .with('err:arg:invalid-type', () =>
      typeof expected === 'string' ? `Give it a ${expected}${given}.` : toSentence(message),
    )
    .with('err:arg:invalid-choice', () =>
      typeof choices === 'string' ? `Give it one of ${choices}${given}.` : toSentence(message),
    )
    .with('err:arg:missing-value', () => missingValueMessage)
    .with('err:arg:required-positional', () => missingPositionalMessage)
    .with('err:arg:required-option', () => 'Give this flag. The command needs it.')
    .with('err:arg:unknown-option', () => 'The command takes no such flag.')
    .otherwise(() => toSentence(message));
}
