import type { AnySchema } from '@orpc/contract';
import { isRecord } from '@zgeoff/std';
import {
  dataKeywords,
  jsonSchemaTarget,
  nativeTypeKeyword,
  schemaMapKeywords,
} from '../constants.ts';

type JSONSchema = Record<string, unknown>;

type Direction = 'input' | 'output';

// A `Date` becomes date-time text, and a transform's output, whose type zod can't know, is marked as
// one. Throws when a schema has no JSON Schema form, such as one with a `Map` field.
export function buildJSONSchema(schemas: readonly AnySchema[], direction: Direction): JSONSchema {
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

// What zod hands its `unrepresentable` option. Another schema library reads other options.
interface UnrepresentableContext {
  zodSchema: { def: { type: string } };
}

function buildOneJSONSchema(schema: AnySchema, direction: Direction): JSONSchema {
  const converters: unknown = Reflect.get(schema['~standard'], 'jsonSchema');
  const convert: unknown = isRecord(converters) ? converters[direction] : undefined;

  if (!isConverter(convert)) {
    throw new Error('its schema library gives no Standard JSON Schema');
  }

  const jsonSchema = convert.call(converters, {
    target: jsonSchemaTarget,
    libraryOptions: {
      unrepresentable: (context: UnrepresentableContext) =>
        pickSubstituteSchema(context.zodSchema.def.type, direction),
    },
  });

  if (!isRecord(jsonSchema)) {
    throw new Error('its JSON Schema is no object');
  }

  return jsonSchema;
}

interface ConvertOptions {
  target: string;
  libraryOptions: Readonly<Record<string, unknown>>;
}

function isConverter(value: unknown): value is (this: unknown, options: ConvertOptions) => unknown {
  return typeof value === 'function';
}

// The JSON Schema of a type that zod refuses, or `throw` to refuse it too.
function pickSubstituteSchema(type: string, direction: Direction): JSONSchema | 'throw' {
  if (type === 'date') {
    return {
      type: 'string',
      format: 'date-time',
      ...(direction === 'input' ? { [nativeTypeKeyword]: 'date' } : {}),
    };
  }

  return type === 'transform' && direction === 'output'
    ? { 'x-unrepresentable': 'transform' }
    : 'throw';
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
