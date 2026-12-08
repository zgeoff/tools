import { isArgsValidationError } from 'gunshi';
import { kebabnize } from 'gunshi/utils';
import { extraWordsArg } from '../constants.ts';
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

    return typeof name === 'string' && name !== extraWordsArg
      ? { flag: kebabnize(name), message: formatRefusal(error.code, error.values, error.message) }
      : { message: toSentence(error.message) };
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

  if (code === 'err:arg:invalid-type' && typeof expected === 'string') {
    return `Give it a ${expected}${given}.`;
  }

  if (code === 'err:arg:invalid-choice' && typeof choices === 'string') {
    return `Give it one of ${choices}${given}.`;
  }

  return toSentence(message);
}
