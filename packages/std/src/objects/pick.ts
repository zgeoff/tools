// The exported signature states the picked type, which Object.fromEntries loses inside a generic.
export function pick<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K>;

export function pick(value: object, keys: readonly PropertyKey[]): object {
  const entries = keys
    .filter((key) => key in value)
    .map((key): [PropertyKey, unknown] => [key, Reflect.get(value, key)]);

  return Object.fromEntries(entries);
}
