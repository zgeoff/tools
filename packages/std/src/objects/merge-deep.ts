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

type IsEqual<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

type IsSharedKey<T, K extends PropertyKey, Whole = T> = T extends unknown
  ? K extends keyof T
    ? IsEqual<T[K], Whole[K & keyof Whole]>
    : false
  : never;

// A union takes a narrower patch than one type does, so a patch cannot switch its member. When a
// member is no object, the value may be that member at run time, so an object takes a whole value
// there, one that also keeps to the shared keys.
export type PartialDeep<T> =
  IsUnion<T> extends true
    ? [Exclude<T, MergeableMember<T>>] extends [never]
      ? PartialUnionMembers<T>
      :
          | Exclude<T, MergeableMember<T>>
          | (MergeableMember<T> & PartialUnionMembers<MergeableMember<T>>)
    : T extends WholeValue
      ? T
      : T extends object
        ? { [K in keyof T]?: PartialDeep<T[K]> }
        : T;

// A key that the members do not share, or share with other types, takes no value, so a whole member
// cannot replace another, which run time would merge into it.
type PartialUnionMembers<M> = [M] extends [never]
  ? never
  : {
      [K in AllKeys<M>]?: [IsSharedKey<M, K>] extends [true]
        ? PartialDeep<SharedValue<M, K>>
        : never;
    };

type AllKeys<M> = M extends unknown ? Extract<keyof M, PropertyKey> : never;

type SharedValue<M, K extends PropertyKey> = K extends keyof M ? M[K] : never;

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
