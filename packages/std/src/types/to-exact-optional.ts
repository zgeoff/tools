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

// The copy keeps the prototype of the input, so a method or an accessor that a class defines stays
// on it. The copy holds no `#private` field of the input, so an accessor that reads one throws.
export function toExactOptional<T extends object>(value: T): ExactOptional<T> {
  const copy: object = {};

  Reflect.setPrototypeOf(copy, Reflect.getPrototypeOf(value));

  for (const key of Reflect.ownKeys(value)) {
    const entry: unknown = Reflect.get(value, key);

    if (Object.prototype.propertyIsEnumerable.call(value, key) && entry !== undefined) {
      Object.defineProperty(copy, key, {
        value: entry,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }

  return copy as ExactOptional<T>;
}
