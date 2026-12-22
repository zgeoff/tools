import { ArgsValidationError, ArgsValidationErrorKeys } from 'gunshi';
import type { ArgSchema } from 'gunshi';
import { match } from 'ts-pattern';
import { emptyListText } from '../constants.ts';
import type { FieldFlag, FieldShape, GunshiArgs } from '../types.ts';
import { formatJSONDescription } from './format-json-description.ts';

// gunshi only types each flag and requires none: whoever validates the whole input refuses a
// missing flag.
export function buildFlagArgs(field: FieldFlag, shape: FieldShape): GunshiArgs {
  const flag: ArgSchema = {
    ...buildTypedArg(field, shape),
    ...(field.repeated ? { multiple: true } : {}),
    ...(field.short === undefined ? {} : { short: field.short }),
  };

  if (!field.fromFile) {
    return { [field.flag]: flag };
  }

  return {
    [field.flag]: flag,
    [`${field.flag}-file`]: {
      type: 'string',
      metavar: 'path',
      description: `Read --${field.flag} from this file`,
    },
  };
}

function buildTypedArg(field: FieldFlag, shape: FieldShape): ArgSchema {
  const described = field.description === undefined ? {} : { description: field.description };

  if (shape.textChoices !== undefined) {
    const choices =
      field.repeated && !shape.textChoices.includes(emptyListText)
        ? [...shape.textChoices, emptyListText]
        : shape.textChoices;

    return { type: 'enum', choices, ...described };
  }

  return match(field.type)
    .returnType<ArgSchema>()
    .with('boolean', () => ({ type: 'boolean', negatable: true, ...described }))
    .with('integer', 'number', () => ({
      type: 'number',
      ...(field.repeated ? { parse: parseNumberItem } : {}),
      ...described,
    }))
    .with('string', () => ({ type: 'string', ...described }))
    .with('json', () => ({
      type: 'custom',
      metavar: 'json',
      parse: parseJSONText,
      description: formatJSONDescription(field.description),
    }))
    .exhaustive();
}

// gunshi runs no command whose flag it refuses, so the text of an empty list has to pass its number
// check. It refuses any other text with the error gunshi gives for a number flag with no parser.
function parseNumberItem(text: string): number | string {
  if (text === emptyListText) {
    return text;
  }

  const value = Number(text);

  if (text.trim() === '' || Number.isNaN(value)) {
    throw new ArgsValidationError('expected number', {
      code: ArgsValidationErrorKeys.invalidType,
      values: { expected: 'number' },
    });
  }

  return value;
}

function parseJSONText(text: string): unknown {
  return JSON.parse(text);
}
