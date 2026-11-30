import { types } from 'node:util';

type WholeValue =
  | readonly unknown[]
  | ((...args: never[]) => unknown)
  | Date
  | RegExp
  | ReadonlyMap<unknown, unknown>
  | ReadonlySet<unknown>
  | Promise<unknown>;

type IsUnion<T, Whole = T> = T extends unknown ? ([Whole] extends [T] ? false : true) : never;

type MergeableMember<T> = T extends WholeValue ? never : T extends object ? T : never;

// not a bare `keyof T`, which would make the mapped type distribute over the union
type KeyOf<T> = Extract<keyof T, PropertyKey>;

type IsEqual<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

type IsSharedKey<T, K extends PropertyKey, Whole = T> = T extends unknown
  ? K extends keyof T
    ? IsEqual<T[K], Whole[K & keyof Whole]>
    : false
  : never;

// A union takes a narrower patch than one type does, so a patch cannot switch its member.
export type PartialDeep<T> =
  IsUnion<T> extends true
    ? [Exclude<T, MergeableMember<T>>] extends [never]
      ? { [K in KeyOf<T>]?: [IsSharedKey<T, K>] extends [true] ? PartialDeep<T[K]> : never }
      : T
    : T extends WholeValue
      ? T
      : T extends object
        ? { [K in keyof T]?: PartialDeep<T[K]> }
        : T;

export function mergeDeep<T extends object>(base: T, patch: PartialDeep<T>): T {
  return mergeValues(base, patch) as T;
}

function mergeValues(base: unknown, patch: unknown): unknown {
  return isMergeable(base) && isPlainObject(patch) ? mergeRecords(base, patch) : patch;
}

function isMergeable(value: unknown): value is object {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !types.isDate(value) &&
    !types.isRegExp(value) &&
    !types.isMap(value) &&
    !types.isSet(value) &&
    !types.isPromise(value)
  );
}

function isPlainObject(value: unknown): value is object {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

function mergeRecords(base: object, patch: object): object {
  const merged: object = { ...base };

  Reflect.setPrototypeOf(merged, Reflect.getPrototypeOf(base));

  for (const key of Reflect.ownKeys(patch)) {
    if (Object.prototype.propertyIsEnumerable.call(patch, key)) {
      const current: unknown = Object.getOwnPropertyDescriptor(merged, key)?.value;
      const next: unknown = Reflect.get(patch, key);
      const value = mergeValues(current, next);

      // an assignment to a `__proto__` key calls the inherited setter and
      // replaces the prototype, so each key is defined as an own data property
      Object.defineProperty(merged, key, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }

  return merged;
}
