import { isRecord } from '@zgeoff/std';
import { nativeTypeKeyword } from '../constants.ts';
import { findNullableOption } from '../plan/find-nullable-option.ts';
import { findReferenceTarget } from '../plan/find-reference-target.ts';
import { findDate } from './find-date.ts';

type JSONSchema = Readonly<Record<string, unknown>>;

// The input with a `Date` in place of each date text, where the schema takes a date. JSON has no
// date, so a flag and `--input` both give text. Text that is no date stays, and the server
// refuses it.
export function toDatedInput(root: JSONSchema, input: unknown): unknown {
  return toDatedValue(root, root, input);
}

function toDatedValue(root: JSONSchema, schema: unknown, value: unknown): unknown {
  if (!isRecord(schema)) {
    return value;
  }

  if (schema[nativeTypeKeyword] === 'date') {
    return typeof value === 'string' ? (findDate(value) ?? value) : value;
  }

  const target = findReferenceTarget(root, schema['$ref']) ?? findNullableOption(schema);

  return target === undefined
    ? toDatedChildren(root, schema, value)
    : toDatedValue(root, target, value);
}

function toDatedChildren(root: JSONSchema, schema: JSONSchema, value: unknown): unknown {
  if (Array.isArray(value)) {
    const first: readonly unknown[] = Array.isArray(schema['prefixItems'])
      ? schema['prefixItems']
      : [];

    return value.map((item: unknown, index) =>
      toDatedValue(root, first[index] ?? schema['items'], item),
    );
  }

  if (!isRecord(value)) {
    return value;
  }

  const properties = isRecord(schema['properties']) ? schema['properties'] : {};

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      const property = Object.hasOwn(properties, key)
        ? properties[key]
        : schema['additionalProperties'];

      return [key, toDatedValue(root, property, child)];
    }),
  );
}
