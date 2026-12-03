// Array.isArray narrows to any[], which turns the type check off for each value.
export function isList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}
