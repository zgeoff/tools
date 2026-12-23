import { isRecord } from '@zgeoff/std';

// The other option of a union of null and one schema, which is how a nullable field looks.
export function findNullableOption(
  schema: Readonly<Record<string, unknown>>,
): Record<string, unknown> | undefined {
  const options: readonly unknown[] = Array.isArray(schema['anyOf']) ? schema['anyOf'] : [];
  const others = options.filter((option) => !isRecord(option) || option['type'] !== 'null');
  const [other] = others;

  return options.length === 2 && others.length === 1 && isRecord(other) ? other : undefined;
}
