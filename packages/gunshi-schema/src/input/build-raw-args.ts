import type { ArgSchema } from 'gunshi';
import { extraWordsArg } from '../constants.ts';
import type { GunshiArgs, ParsedFlags } from '../types.ts';

export type RawArgs =
  | { kind: 'ok'; raw: Record<string, unknown> }
  | { kind: 'usage'; message: string };

// A word such as `-15` reaches a positional only after `--`, and a word no positional takes is a
// usage failure. Only the caller's own values are kept, so a default never stands in for a missing
// argument. A flag whose value gunshi refused has none: gunshi's validation error reports it.
export function buildRawArgs(args: GunshiArgs, parsed: ParsedFlags): RawArgs {
  const raw: Record<string, unknown> = Object.fromEntries(
    Object.keys(args).flatMap((name) =>
      name !== extraWordsArg && parsed.explicit[name] === true && Object.hasOwn(parsed.values, name)
        ? [[name, parsed.values[name]]]
        : [],
    ),
  );

  const extra =
    parsed.explicit[extraWordsArg] === true ? toWords(parsed.values[extraWordsArg]) : [];

  const positionals = Object.entries(args).filter(
    ([name, schema]) => name !== extraWordsArg && schema.type === 'positional',
  );

  // The words after `--` go on where the words before it stopped, in the declared order: an unset
  // scalar takes one word, and a list takes every word left, as gunshi fills them before `--`.
  const restWords = [...parsed.rest];

  for (const [name, schema] of positionals) {
    const [word] = restWords;

    if (word === undefined) {
      break;
    }

    if (schema.multiple === true) {
      const restValues = restWords.splice(0).map((restWord) => parseWord(schema, restWord));

      raw[name] = [...toWords(raw[name]), ...restValues];
    } else if (!Object.hasOwn(raw, name)) {
      restWords.shift();

      raw[name] = parseWord(schema, word);
    }
  }

  const leftover = [...extra, ...restWords];

  if (leftover.length > 0) {
    return {
      kind: 'usage',
      message: `The command takes no argument ${leftover.map((word) => `\`${String(word)}\``).join(', ')}.`,
    };
  }

  return { kind: 'ok', raw };
}

// gunshi leaves a multiple positional that took no word unset.
function toWords(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

// A parser's result is the value, `null` included; only a positional with no parser keeps the word.
function parseWord(schema: ArgSchema, word: string): unknown {
  return schema.parse === undefined ? word : schema.parse(word);
}
