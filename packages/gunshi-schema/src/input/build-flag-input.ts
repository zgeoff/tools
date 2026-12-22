import { emptyListText, missingPositionalMessage } from '../constants.ts';
import type { FieldFlag, FlagInput, GunshiFlags } from '../types.ts';
import { buildFlagUsage } from './build-flag-usage.ts';
import { isEmptyListAllowed } from './is-empty-list-allowed.ts';

export function buildFlagInput(
  flags: GunshiFlags,
  raw: Readonly<Record<string, unknown>>,
  fileTexts: ReadonlyMap<string, string>,
): FlagInput {
  const input: Record<string, unknown> = {};

  for (const field of flags.fields) {
    const fileText = fileTexts.get(field.flag);

    if (fileText !== undefined) {
      const text = fileText.replace(/\r?\n$/v, '');
      const parsed = field.type === 'json' ? findJSONValue(text) : { value: text };

      if (parsed === undefined) {
        return buildFlagUsage([
          { flag: `--${field.flag}-file`, message: 'The file holds no JSON.' },
        ]);
      }

      input[field.field] = parsed.value;
    } else if (Object.hasOwn(raw, field.flag)) {
      const value = raw[field.flag];

      input[field.field] = isEmptyList(field, value) ? [] : value;
    } else if (field.positional && field.required) {
      return buildFlagUsage([{ positional: field.flag, message: missingPositionalMessage }]);
    }
  }

  return { kind: 'ok', input };
}

// The value wrapped, so a file that holds `null` differs from one that holds no JSON.
function findJSONValue(text: string): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return undefined;
  }
}

function isEmptyList(field: FieldFlag, value: unknown): boolean {
  return (
    isEmptyListAllowed(field) &&
    Array.isArray(value) &&
    value.length === 1 &&
    value[0] === emptyListText
  );
}
