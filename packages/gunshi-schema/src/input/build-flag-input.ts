import type { FlagInput, GunshiFlags } from '../types.ts';

// The input that the caller's own flags, words and files give, keyed by field. `fileTexts` holds
// the text of each `--<flag>-file`, keyed by the flag it stands in for. A file loses one trailing
// newline and keeps the rest of its text.
export function buildFlagInput(
  flags: GunshiFlags,
  raw: Readonly<Record<string, unknown>>,
  fileTexts: Readonly<Record<string, string>>,
): FlagInput {
  const input: Record<string, unknown> = {};

  for (const field of flags.fields) {
    if (Object.hasOwn(fileTexts, field.flag)) {
      const text = (fileTexts[field.flag] ?? '').replace(/\r?\n$/v, '');
      const parsed = field.type === 'json' ? findJSONValue(text) : { value: text };

      if (parsed === undefined) {
        return { kind: 'usage', message: `The file for --${field.flag}-file holds no JSON.` };
      }

      input[field.field] = parsed.value;
    } else if (Object.hasOwn(raw, field.flag)) {
      input[field.field] = raw[field.flag];
    } else if (field.positional && field.required) {
      return { kind: 'usage', message: `Give the argument <${field.flag}>.` };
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
