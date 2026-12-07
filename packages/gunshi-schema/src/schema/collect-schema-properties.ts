import { isRecord } from '@zgeoff/std';
import type { SchemaProperty } from '../types.ts';

// The JSON Schema of an input gives each field's type. Every field of a union becomes a flag, and
// whoever validates the input checks which branch matched.
export function collectSchemaProperties(
  jsonSchema: unknown,
): Readonly<Record<string, SchemaProperty>> {
  const definitions =
    isRecord(jsonSchema) && isRecord(jsonSchema['$defs']) ? jsonSchema['$defs'] : {};

  return Object.fromEntries(collectProperties(jsonSchema, definitions));
}

type Definitions = Readonly<Record<string, unknown>>;

// A Map holds any field name, `constructor` included, as its own key.
type Properties = ReadonlyMap<string, SchemaProperty>;

// A union of objects, such as a discriminated union, puts its fields under `oneOf` or `anyOf`, and
// an intersection puts them under `allOf`. A field is required when the schema itself or a part of
// its `allOf` requires it, or when every branch of a union does.
function collectProperties(jsonSchema: unknown, definitions: Definitions): Properties {
  const schema = findReferenced(jsonSchema, definitions);

  if (!isRecord(schema)) {
    return new Map();
  }

  const required = new Set(toList(schema['required']));

  const properties = isRecord(schema['properties']) ? schema['properties'] : {};

  const own = new Map(
    Object.entries(properties).flatMap(([name, property]): [string, SchemaProperty][] => {
      const referenced = findReferenced(property, definitions);

      return isRecord(referenced)
        ? [[name, { schema: referenced, required: required.has(name) }]]
        : [];
    }),
  );

  const parts = toList(schema['allOf']).map((part) => collectProperties(part, definitions));

  const unions = [toList(schema['oneOf']), toList(schema['anyOf'])].map((branches) =>
    branches.map((branch) => collectProperties(branch, definitions)),
  );

  const collected = new Map<string, SchemaProperty>();

  const unionGroups = unions.flatMap((branches) => toUnionGroups(branches));

  for (const group of [own, ...parts, ...unionGroups]) {
    for (const [name, property] of group) {
      const seen = collected.get(name);
      const merged = seen === undefined ? property : pickMergedProperty(seen, property);

      collected.set(name, merged);
    }
  }

  return collected;
}

// The schema a local `$ref` names, or the schema itself when it holds no such reference.
function findReferenced(jsonSchema: unknown, definitions: Definitions): unknown {
  const reference = isRecord(jsonSchema) ? jsonSchema['$ref'] : undefined;
  const prefix = '#/$defs/';

  if (typeof reference !== 'string' || !reference.startsWith(prefix)) {
    return jsonSchema;
  }

  const name = toPointerSegment(reference.slice(prefix.length));

  return Object.hasOwn(definitions, name) ? definitions[name] : jsonSchema;
}

// A JSON Pointer escapes `/` as `~1` and `~` as `~0`; decoding `~1` first keeps `~01` as `~1`.
function toPointerSegment(escaped: string): string {
  return escaped.replaceAll('~1', '/').replaceAll('~0', '~');
}

function toList(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

// The branches of one union as groups to merge, with each field required only when every branch
// requires it.
function toUnionGroups(branches: readonly Properties[]): readonly Properties[] {
  return branches.map(
    (branch) =>
      new Map(
        [...branch].map(([name, property]) => [
          name,
          {
            schema: property.schema,
            required: branches.every((other) => other.get(name)?.required === true),
          },
        ]),
      ),
  );
}

// A field that two branches type differently, items included, takes JSON text, so either branch's
// value parses. Two enums of one type join their choices.
function pickMergedProperty(seen: SchemaProperty, property: SchemaProperty): SchemaProperty {
  return {
    schema: pickMergedSchema(seen.schema, property.schema),
    required: seen.required || property.required,
  };
}

function pickMergedSchema(
  seen: SchemaProperty['schema'],
  schema: SchemaProperty['schema'],
): SchemaProperty['schema'] {
  if (seen['type'] !== schema['type'] || findItemType(seen) !== findItemType(schema)) {
    return {};
  }

  const seenChoices: unknown = seen['enum'];
  const choices: unknown = schema['enum'];

  if (!Array.isArray(seenChoices) || !Array.isArray(choices)) {
    return seenChoices === choices ? seen : {};
  }

  const seenList: unknown[] = seenChoices;
  const list: unknown[] = choices;

  return { ...seen, enum: [...new Set([...seenList, ...list])] };
}

function findItemType(schema: SchemaProperty['schema']): unknown {
  return isRecord(schema['items']) ? schema['items']['type'] : undefined;
}
