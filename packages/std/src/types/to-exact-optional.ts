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

type IsEqual<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

// The copy holds the own enumerable keys, so a getter that sits on a prototype is lost. A getter
// reads as a readonly key, and a type cannot tell a prototype's getter from an own readonly field,
// so the input may hold no readonly key.
type HasReadonlyKey<T> = {
  [K in keyof T]-?: IsEqual<Pick<T, K>, { -readonly [Q in K]: T[Q] }> extends true ? never : K;
}[keyof T];

type PlainObject<T> = T extends unknown ? ([HasReadonlyKey<T>] extends [never] ? T : never) : never;

export function toExactOptional<T extends object>(value: T & PlainObject<T>): ExactOptional<T> {
  const entries = Reflect.ownKeys(value)
    .filter((key) => Object.prototype.propertyIsEnumerable.call(value, key))
    .map((key): [PropertyKey, unknown] => [key, Reflect.get(value, key)])
    .filter(([, entry]) => entry !== undefined);

  return Object.fromEntries(entries) as ExactOptional<T>;
}
