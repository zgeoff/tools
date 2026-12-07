import { kebabnize } from 'gunshi/utils';
import { extraWordsArg } from '../constants.ts';
import { collectSchemaProperties } from '../schema/collect-schema-properties.ts';
import { pickFieldShape } from '../schema/pick-field-shape.ts';
import type { FieldShape } from '../schema/pick-field-shape.ts';
import type { FieldFlag, FlagOptions, GunshiArgs, GunshiFlags, SchemaProperty } from '../types.ts';
import { buildFlagArgs } from './build-flag-args.ts';
import { buildPositionalArg } from './build-positional-arg.ts';

// Each field of the input's JSON Schema becomes a flag, or a positional when the options name it.
// gunshi assigns positionals in key order, so they follow the flags in the order the options give.
// Options and schemas that give no usable command line throw, for the caller to fix at start-up.
export function buildGunshiFlags(inputJSONSchema: unknown, options: FlagOptions = {}): GunshiFlags {
  const properties = collectSchemaProperties(inputJSONSchema);
  const positionals = options.positionals ?? [];

  for (const field of [...positionals, ...Object.keys(options.flags ?? {})]) {
    if (!Object.hasOwn(properties, field)) {
      throw new Error(`The input schema has no field \`${field}\`.`);
    }
  }

  const shaped = Object.entries(properties).map(([field, property]) =>
    buildShapedField(field, property, options),
  );

  const fields = shaped.map((entry) => entry.field);

  refuseBadPositionals(positionals, fields);
  refuseSharedNames(fields);

  const flagArgs = shaped.flatMap((entry) =>
    entry.field.positional ? [] : Object.entries(buildFlagArgs(entry.field, entry.shape)),
  );

  const positionalArgs = positionals.flatMap((name) =>
    fields
      .filter((field) => field.field === name)
      .map((field) => [field.flag, buildPositionalArg(field)] as const),
  );

  const args: GunshiArgs = Object.fromEntries([
    ...flagArgs,
    ...positionalArgs,
    [extraWordsArg, { type: 'positional', required: false, multiple: true, hidden: true }],
  ]);

  return { args, fields };
}

interface ShapedField {
  field: FieldFlag;
  shape: FieldShape;
}

function buildShapedField(
  name: string,
  property: SchemaProperty,
  options: FlagOptions,
): ShapedField {
  const positional = options.positionals?.includes(name) ?? false;
  const override = Object.hasOwn(options.flags ?? {}, name) ? options.flags?.[name] : undefined;
  const shape = pickFieldShape(property.schema, positional);
  const flag = kebabnize(name);
  const choices = property.schema['enum'];
  const description = property.schema['description'];

  if (positional && (override?.short !== undefined || override?.fromFile === true)) {
    throw new Error(`The positional \`${name}\` takes no \`short\` and no \`fromFile\`.`);
  }

  if (override?.short !== undefined && !/^[A-Za-z]$/v.test(override.short)) {
    throw new Error(`The short flag of \`${name}\` must be one letter, not \`${override.short}\`.`);
  }

  if (
    override?.fromFile === true &&
    (shape.repeated || (shape.type !== 'string' && shape.type !== 'json'))
  ) {
    throw new Error(
      `--${flag} can't be read from a file: \`fromFile\` is for a string or a JSON-text flag.`,
    );
  }

  return {
    shape,
    field: {
      field: name,
      flag,
      type: shape.type,
      ...(Array.isArray(choices) ? { choices } : {}),
      ...(override?.short === undefined ? {} : { short: override.short }),
      fromFile: override?.fromFile === true,
      repeated: shape.repeated,
      required: property.required,
      positional,
      ...(typeof description === 'string' ? { description } : {}),
    },
  };
}

// gunshi gives a list positional every word left, so one before another positional would starve it.
function refuseBadPositionals(positionals: readonly string[], fields: readonly FieldFlag[]): void {
  const repeatedName = positionals.find((name, index) => positionals.indexOf(name) !== index);

  if (repeatedName !== undefined) {
    throw new Error(`The positional \`${repeatedName}\` is listed twice.`);
  }

  const list = positionals
    .slice(0, -1)
    .find((name) => fields.some((field) => field.field === name && field.repeated));

  if (list !== undefined) {
    throw new Error(`The positional \`${list}\` takes a list, so it must come last.`);
  }
}

// `--<flag>` and `--no-<flag>` are one boolean flag, and a flag read from a file also takes
// `--<flag>-file`.
function refuseSharedNames(fields: readonly FieldFlag[]): void {
  const names = fields.flatMap((field) => [
    field.flag,
    ...(field.type === 'boolean' && !field.positional ? [`no-${field.flag}`] : []),
    ...(field.fromFile ? [`${field.flag}-file`] : []),
  ]);

  const sharedName = [...names, extraWordsArg].find(
    (name, index, all) => all.indexOf(name) !== index,
  );

  if (sharedName !== undefined) {
    throw new Error(`Two fields map to the flag name \`${sharedName}\`.`);
  }

  const shorts = fields.flatMap((field) => (field.short === undefined ? [] : [field.short]));
  const sharedShort = shorts.find((short, index) => shorts.indexOf(short) !== index);

  if (sharedShort !== undefined) {
    throw new Error(`Two fields take the short flag \`-${sharedShort}\`.`);
  }
}
