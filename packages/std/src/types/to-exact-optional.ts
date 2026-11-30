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

// The exported signature states the result type, which Object.fromEntries loses inside a generic.
export function toExactOptional<T extends object>(value: T): ExactOptional<T>;

export function toExactOptional(value: object): object {
  const entries = Reflect.ownKeys(value)
    .filter((key) => Object.prototype.propertyIsEnumerable.call(value, key))
    .map((key): [PropertyKey, unknown] => [key, Reflect.get(value, key)])
    .filter(([, entry]) => entry !== undefined);

  return Object.fromEntries(entries);
}
