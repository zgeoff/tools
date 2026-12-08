import { isOneOf, isRecord } from '@zgeoff/std';
import type { FieldShape, SchemaProperty } from '../types.ts';

const scalarTypes = ['string', 'number', 'integer', 'boolean'] as const;

export function pickFieldShape(schema: SchemaProperty['schema'], positional: boolean): FieldShape {
  const textChoices = pickTextChoices(schema['enum']);

  if (textChoices !== undefined) {
    return { type: 'string', repeated: false, textChoices };
  }

  if (isOneOf(schema['type'], scalarTypes)) {
    return { type: schema['type'], repeated: false };
  }

  if (schema['type'] !== 'array') {
    return { type: 'json', repeated: false };
  }

  const items = isRecord(schema['items']) ? schema['items'] : {};

  if (isOneOf(items['type'], scalarTypes)) {
    const itemChoices = pickTextChoices(items['enum']);

    return {
      type: items['type'],
      repeated: true,
      ...(itemChoices === undefined ? {} : { textChoices: itemChoices }),
    };
  }

  return { type: 'json', repeated: positional };
}

function pickTextChoices(choices: unknown): readonly string[] | undefined {
  if (!Array.isArray(choices) || choices.length === 0) {
    return undefined;
  }

  const textChoices = choices.filter((choice) => typeof choice === 'string');

  return textChoices.length === choices.length ? textChoices : undefined;
}
