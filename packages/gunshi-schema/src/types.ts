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

export type FlagInput =
  | { kind: 'ok'; input: Record<string, unknown> }
  | { kind: 'usage'; message: string };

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
