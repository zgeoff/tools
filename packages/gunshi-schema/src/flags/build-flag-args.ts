import type { ArgSchema } from 'gunshi';
import { match } from 'ts-pattern';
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
    return { type: 'enum', choices: shape.textChoices, ...described };
  }

  return match(field.type)
    .returnType<ArgSchema>()
    .with('boolean', () => ({ type: 'boolean', negatable: true, ...described }))
    .with('integer', 'number', () => ({ type: 'number', ...described }))
    .with('string', () => ({ type: 'string', ...described }))
    .with('json', () => ({
      type: 'custom',
      metavar: 'json',
      parse: parseJSONText,
      description: formatJSONDescription(field.description),
    }))
    .exhaustive();
}

function parseJSONText(text: string): unknown {
  return JSON.parse(text);
}
