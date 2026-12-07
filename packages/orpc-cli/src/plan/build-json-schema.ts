import type { AnySchema } from '@orpc/contract';
import { isRecord } from '@zgeoff/std';
import { jsonSchemaTarget } from '../constants.ts';

type JSONSchema = Record<string, unknown>;

// Throws when a schema has no JSON Schema form, such as one with a `Date` field.
export function buildJSONSchema(
  schemas: readonly AnySchema[],
  direction: 'input' | 'output',
): JSONSchema {
  const parts = schemas.map((schema) => buildOneJSONSchema(schema, direction));
  const [first] = parts;

  if (first === undefined) {
    return {};
  }

  if (parts.length === 1) {
    return first;
  }

  const scoped = parts.map((part, index) => buildScopedPart(part, `schema-${index + 1}`));

  const definitions: JSONSchema = Object.fromEntries(
    scoped.flatMap((part) => Object.entries(part.definitions)),
  );

  return {
    allOf: scoped.map((part) => part.schema),
    ...(Object.keys(definitions).length === 0 ? {} : { $defs: definitions }),
  };
}

function buildOneJSONSchema(schema: AnySchema, direction: 'input' | 'output'): JSONSchema {
  const converters: unknown = Reflect.get(schema['~standard'], 'jsonSchema');
  const convert: unknown = isRecord(converters) ? converters[direction] : undefined;

  if (!isConverter(convert)) {
    throw new Error('its schema library gives no Standard JSON Schema');
  }

  const jsonSchema = convert.call(converters, { target: jsonSchemaTarget });

  if (!isRecord(jsonSchema)) {
    throw new Error('its JSON Schema is no object');
  }

  return jsonSchema;
}

interface ConvertOptions {
  target: string;
}

function isConverter(value: unknown): value is (this: unknown, options: ConvertOptions) => unknown {
  return typeof value === 'function';
}

interface ScopedPart {
  schema: JSONSchema;
  definitions: JSONSchema;
}

const definitionsPrefix = '#/$defs/';

// A `$ref` points into the root, and the root of a joined schema holds every part, so each part's
// definitions take the part's own names there. A part loses its own `$id`: with it, the part's
// references would point into the part, where the flag mapping never looks.
function buildScopedPart(resource: JSONSchema, scope: string): ScopedPart {
  const part = Object.fromEntries(Object.entries(resource).filter(([key]) => key !== '$id'));
  const id = resource['$id'];

  const toScoped = (absolute: string): string => {
    const reference =
      typeof id === 'string' && absolute.startsWith(`${id}#`)
        ? absolute.slice(id.length)
        : absolute;

    if (reference.startsWith(definitionsPrefix)) {
      return `${definitionsPrefix}${scope}-${reference.slice(definitionsPrefix.length)}`;
    }

    return reference === '#' || reference.startsWith('#/')
      ? `${definitionsPrefix}${scope}${reference.slice(1)}`
      : reference;
  };

  const ownDefinitions = isRecord(part['$defs']) ? part['$defs'] : {};

  const schema = toScopedSchema(
    Object.fromEntries(
      Object.entries(part).filter(([key]) => key !== '$schema' && key !== '$defs'),
    ),
    toScoped,
  );

  const definitions = Object.fromEntries(
    Object.entries(ownDefinitions).map(([name, definition]) => [
      `${scope}-${name}`,
      toScopedValue(definition, toScoped),
    ]),
  );

  const pointsAtItself = collectReferences(part).some(
    (reference) => !reference.startsWith(definitionsPrefix) && toScoped(reference) !== reference,
  );

  return {
    schema,
    definitions: pointsAtItself ? { ...definitions, [scope]: schema } : definitions,
  };
}

type ToReference = (reference: string) => string;

// The keywords whose value is data, where a `$ref` key is no reference.
const dataKeywords = new Set(['const', 'default', 'enum', 'examples']);

// The keywords whose value maps names to schemas, where a key is a name and no keyword.
const schemaMapKeywords = new Set(['$defs', 'dependentSchemas', 'patternProperties', 'properties']);

function toScopedSchema(schema: JSONSchema, toReference: ToReference): JSONSchema {
  if (isResource(schema)) {
    return schema;
  }

  return Object.fromEntries(
    Object.entries(schema).map(([key, child]) => {
      if (key === '$ref' && typeof child === 'string') {
        return [key, toReference(child)];
      }

      if (dataKeywords.has(key)) {
        return [key, child];
      }

      if (schemaMapKeywords.has(key) && isRecord(child)) {
        return [
          key,
          Object.fromEntries(
            Object.entries(child).map(([name, named]) => [name, toScopedValue(named, toReference)]),
          ),
        ];
      }

      return [key, toScopedValue(child, toReference)];
    }),
  );
}

// In draft 2020-12, a nested schema with its own `$id` is a root of its own: a `#` reference inside it
// points into it, at the definitions it keeps, so it stays as it is.
function isResource(schema: JSONSchema): boolean {
  return typeof schema['$id'] === 'string';
}

function toScopedValue(value: unknown, toReference: ToReference): unknown {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => toScopedValue(item, toReference));
  }

  return isRecord(value) ? toScopedSchema(value, toReference) : value;
}

function collectReferences(schema: JSONSchema): string[] {
  const references: string[] = [];

  toScopedSchema(schema, (reference) => {
    references.push(reference);

    return reference;
  });

  return references;
}
