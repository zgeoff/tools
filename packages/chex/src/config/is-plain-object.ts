import { isRecord } from '@zgeoff/std';

// Whether a config value is an object literal, and no array, class instance or function
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}
