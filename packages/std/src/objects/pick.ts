// A key list typed as a union can hold fewer keys than the union names, so each picked key is
// optional.
export function pick<T extends object, K extends keyof T>(
  value: T,
  keys: readonly K[],
): Partial<Pick<T, K>> {
  const picked: Partial<Pick<T, K>> = {};

  for (const key of keys) {
    // an assignment to a `__proto__` key calls the inherited setter and
    // replaces the prototype, so each key is defined as an own data property
    if (key in value) {
      Object.defineProperty(picked, key, {
        value: value[key],
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }

  return picked;
}
