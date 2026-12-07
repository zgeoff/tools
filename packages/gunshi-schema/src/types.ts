import type { ArgSchema, ArgToken } from 'gunshi';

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
  // What gunshi parses with.
  args: GunshiArgs;

  // One per input field.
  fields: readonly FieldFlag[];
}

export type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'json';

export interface FieldFlag {
  // The input field's name.
  field: string;

  // The flag's name, in kebab case.
  flag: string;
  type: FieldType;

  // The enum values, of any JSON type.
  choices?: readonly unknown[];
  short?: string;
  fromFile: boolean;
  repeated: boolean;
  required: boolean;
  positional: boolean;
  description?: string;
}

// The parts of gunshi's command context that the reader needs. Any `CommandContext` fits, whatever
// its args: gunshi's own default context types no list value, so a `Pick` of it would refuse one.
export interface ParsedFlags {
  tokens: readonly ArgToken[];
  values: Readonly<Record<string, unknown>>;
  explicit: Readonly<Record<string, boolean>>;

  // The words after `--`.
  rest: readonly string[];
}

export type FlagInput =
  | { kind: 'ok'; input: Record<string, unknown> }
  | { kind: 'usage'; message: string };

export interface FieldShape {
  type: FieldType;

  // Whether the field takes a value per flag or per word, and gathers them in a list.
  repeated: boolean;

  // The enum values, when every one is a string, for gunshi to check.
  textChoices?: readonly string[];
}

export interface SchemaProperty {
  // The field's JSON Schema, or an empty one when two branches type the field differently.
  schema: Readonly<Record<string, unknown>>;
  required: boolean;
}
