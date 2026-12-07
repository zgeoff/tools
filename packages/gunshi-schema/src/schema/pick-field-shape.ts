import { isOneOf, isRecord } from '@zgeoff/std';
import type { FieldType, SchemaProperty } from '../types.ts';

export interface FieldShape {
  type: FieldType;

  // Whether the field takes a value per flag or per word, and gathers them in a list.
  repeated: boolean;

  // The enum values, when every one is a string, for gunshi to check.
  textChoices?: readonly string[];
}

const scalarTypes = ['string', 'number', 'integer', 'boolean'] as const;

// A scalar field takes its own type, and a list of scalars takes one value per flag or word. Any
// other field takes JSON text: its flag takes the whole value, and a positional list takes one
// JSON value per word.
export function pickFieldShape(schema: SchemaProperty['schema'], positional: boolean): FieldShape {
  const choices = Array.isArray(schema['enum']) ? schema['enum'] : [];
  const textChoices = choices.filter((choice) => typeof choice === 'string');

  if (textChoices.length > 0 && textChoices.length === choices.length) {
    return { type: 'string', repeated: false, textChoices };
  }

  if (isOneOf(schema['type'], scalarTypes)) {
    return { type: schema['type'], repeated: false };
  }

  if (schema['type'] !== 'array') {
    return { type: 'json', repeated: false };
  }

  const itemType = isRecord(schema['items']) ? schema['items']['type'] : undefined;

  if (isOneOf(itemType, scalarTypes)) {
    return { type: itemType, repeated: true };
  }

  return { type: 'json', repeated: positional };
}
