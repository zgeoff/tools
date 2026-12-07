import { isRecord } from '@zgeoff/std';
import type { InputKind } from '../types.ts';

// An input takes flags when it is an object: a union takes them when every branch is one.
export function pickInputKind(
  jsonSchema: Readonly<Record<string, unknown>> | undefined,
): InputKind {
  if (jsonSchema === undefined) {
    return 'none';
  }

  const definitions = isRecord(jsonSchema['$defs']) ? jsonSchema['$defs'] : {};

  return isObjectSchema(jsonSchema, definitions, 0) ? 'object' : 'value';
}

const maxReferenceDepth = 32;

function isObjectSchema(
  jsonSchema: unknown,
  definitions: Readonly<Record<string, unknown>>,
  depth: number,
): boolean {
  if (!isRecord(jsonSchema) || depth > maxReferenceDepth) {
    return false;
  }

  const reference = jsonSchema['$ref'];
  const prefix = '#/$defs/';

  if (typeof reference === 'string' && reference.startsWith(prefix)) {
    const name = reference.slice(prefix.length).replaceAll('~1', '/').replaceAll('~0', '~');

    return isObjectSchema(definitions[name], definitions, depth + 1);
  }

  if (jsonSchema['type'] === 'object' || isRecord(jsonSchema['properties'])) {
    return true;
  }

  const isObjectPart = (part: unknown) => isObjectSchema(part, definitions, depth + 1);
  const parts = toList(jsonSchema['allOf']);
  const branches = [...toList(jsonSchema['anyOf']), ...toList(jsonSchema['oneOf'])];

  return (
    parts.some((part) => isObjectPart(part)) ||
    (branches.length > 0 && branches.every((branch) => isObjectPart(branch)))
  );
}

function toList(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}
