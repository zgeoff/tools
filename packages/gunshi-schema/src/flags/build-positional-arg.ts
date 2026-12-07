import type { ArgSchema } from 'gunshi';
import type { FieldFlag, FieldType } from '../types.ts';
import { formatJSONDescription } from './format-json-description.ts';

// A positional converts each word to its field's type. It is optional to gunshi, so the reader of
// the parsed flags reports a missing one.
export function buildPositionalArg(field: FieldFlag): ArgSchema {
  const description =
    field.type === 'json' ? formatJSONDescription(field.description) : field.description;

  return {
    type: 'positional',
    required: false,
    ...(field.repeated ? { multiple: true } : {}),
    parse: (word: string) => toTyped(word, field.type),
    ...(description === undefined ? {} : { description }),
  };
}

// A word that does not convert stays text, so whoever validates the input rejects it with its path.
function toTyped(word: string, type: FieldType): unknown {
  if (type === 'json') {
    return parseJSONWord(word);
  }

  if (type === 'number' || type === 'integer') {
    const value = Number(word);

    return word.trim() === '' || Number.isNaN(value) ? word : value;
  }

  if (type === 'boolean' && (word === 'true' || word === 'false')) {
    return word === 'true';
  }

  return word;
}

function parseJSONWord(word: string): unknown {
  try {
    return JSON.parse(word);
  } catch {
    return word;
  }
}
