import { isRecord } from '@zgeoff/std';
import { dataKeywords, nativeTypeKeyword, schemaMapKeywords } from '../constants.ts';
import { findNullableOption } from './find-nullable-option.ts';
import { findReferenceTarget } from './find-reference-target.ts';

type JSONSchema = Readonly<Record<string, unknown>>;

// Whether the schema takes a date where the place alone doesn't say so, such as in one member of a
// union. The CLI can't tell there whether date text is a date or a string.
export function hasAmbiguousDate(root: JSONSchema): boolean {
  return isAmbiguousIn(root, true, { root, seen: new Set() });
}

interface Walk {
  root: JSONSchema;
  seen: Set<string>;
}

// the keywords under which a value's place names the one schema it takes
const plainKeywords = new Set(['additionalProperties', 'items', 'prefixItems', 'properties']);

function isAmbiguousIn(schema: unknown, isPlain: boolean, walk: Walk): boolean {
  if (Array.isArray(schema)) {
    return schema.some((item) => isAmbiguousIn(item, isPlain, walk));
  }

  if (!isRecord(schema)) {
    return false;
  }

  if (schema[nativeTypeKeyword] === 'date') {
    return !isPlain;
  }

  if (isAmbiguousTarget(schema['$ref'], isPlain, walk)) {
    return true;
  }

  const nullable = findNullableOption(schema);

  if (nullable !== undefined) {
    return isAmbiguousIn(nullable, isPlain, walk);
  }

  return Object.entries(schema).some(([keyword, child]) => {
    // a definition counts where a reference uses it
    if (keyword === '$defs' || dataKeywords.has(keyword)) {
      return false;
    }

    const schemas =
      schemaMapKeywords.has(keyword) && isRecord(child) ? Object.values(child) : child;

    return isAmbiguousIn(schemas, isPlain && plainKeywords.has(keyword), walk);
  });
}

// A schema can hold itself, so each reference is followed once per kind of place.
function isAmbiguousTarget(reference: unknown, isPlain: boolean, walk: Walk): boolean {
  const target = findReferenceTarget(walk.root, reference);
  const key = `${String(isPlain)} ${String(reference)}`;

  if (target === undefined || walk.seen.has(key)) {
    return false;
  }

  walk.seen.add(key);

  return isAmbiguousIn(target, isPlain, walk);
}
