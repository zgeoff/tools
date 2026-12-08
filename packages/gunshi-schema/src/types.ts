import type { ArgSchema, CommandContext } from 'gunshi';

export interface FlagOptions {
  // In order. A field that is no scalar takes JSON text, and only the last may be a list.
  positionals?: readonly string[];
  flags?: Readonly<Record<string, FlagOverride>>;
}

export interface FlagOverride {
  // One letter.
  short?: string;

  // Adds `--<flag>-file <path>`, for a string or a JSON-text flag only, never for a positional.
  fromFile?: true;
}

export type GunshiArgs = Readonly<Record<string, ArgSchema>>;

export interface GunshiFlags {
  args: GunshiArgs;
  fields: readonly FieldFlag[];
}

export type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'json';

export interface FieldFlag {
  field: string;
  flag: string;
  type: FieldType;
  choices?: readonly unknown[];
  short?: string;
  fromFile: boolean;
  repeated: boolean;
  required: boolean;
  positional: boolean;
  description?: string;
}

export type ParsedFlags = Pick<
  CommandContext,
  'tokens' | 'values' | 'explicit' | 'rest' | 'validationError'
>;

export interface FlagIssue {
  // The flag as the caller typed it, with its dashes, such as `--expect-data` or `-d`. An issue of
  // a schema validation has the long flag of its field.
  flag?: string;

  // A positional's name as the usage line shows it, such as `item`. An issue names a flag, a
  // positional, or neither.
  positional?: string;

  // The place inside a JSON-text flag's value, or the whole input path when no flag matches.
  path?: readonly (string | number)[];

  // The problem and its fix.
  message: string;
}

export interface FlagUsage {
  kind: 'usage';

  // One line for a person. The issues hold the detail.
  message: string;
  issues: readonly FlagIssue[];
}

export type FlagInput = { kind: 'ok'; input: Record<string, unknown> } | FlagUsage;

// An issue of a Standard Schema validation, which zod's issues fit too.
export interface SchemaIssue {
  path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
  message: string;
}

export interface FieldShape {
  type: FieldType;

  repeated: boolean;
  textChoices?: readonly string[];
}

export interface SchemaProperty {
  // The field's JSON Schema, or an empty one when two branches type the field differently.
  schema: Readonly<Record<string, unknown>>;
  required: boolean;
}
