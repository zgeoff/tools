type UndefinedKeys<T> = {
  [K in keyof T]-?: undefined extends T[K] ? K : never;
}[keyof T];

// Editors list an intersection's keys only once it is flattened into one object type.
type Simplify<T> = { [K in keyof T]: T[K] };

export type ExactOptional<T extends object> = T extends unknown
  ? Simplify<
      Pick<T, Exclude<keyof T, UndefinedKeys<T>>> & {
        [K in keyof Pick<T, UndefinedKeys<T>>]?: Exclude<T[K], undefined>;
      }
    >
  : never;

// A copy of a class instance holds none of its `#private` fields, so a method or an accessor that
// reads one would throw on the copy, and no type can tell such an instance from a plain object.
// The helper takes plain objects only: a root prototype, from any realm, or none.
export function toExactOptional<T extends object>(value: T): ExactOptional<T> {
  const prototype = Reflect.getPrototypeOf(value);

  if (prototype !== null && Reflect.getPrototypeOf(prototype) !== null) {
    throw new TypeError('toExactOptional takes a plain object, such as an object literal');
  }

  const copy: object = {};

  Reflect.setPrototypeOf(copy, prototype);

  for (const key of Reflect.ownKeys(value)) {
    const entry: unknown = Reflect.get(value, key);

    if (entry === undefined) {
      // Dropping the key would expose the member of the same name that the prototype holds.
      if (prototype !== null && Reflect.has(prototype, key)) {
        throw new TypeError(
          `toExactOptional cannot drop ${String(key)}, since its prototype holds that name`,
        );
      }
    } else {
      Object.defineProperty(copy, key, {
        value: entry,
        writable: true,
        enumerable: Object.prototype.propertyIsEnumerable.call(value, key),
        configurable: true,
      });
    }
  }

  return copy as ExactOptional<T>;
}
