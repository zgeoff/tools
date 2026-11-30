type TaggedBase = string | number | bigint;

type Untagged<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends bigint
      ? bigint
      : never;

type TagKey<T> = Exclude<keyof T, keyof Untagged<T>>;

type TaggedSource<T> = [TagKey<T>] extends [never]
  ? never
  : Untagged<T> & Pick<T, TagKey<T>> extends T
    ? Untagged<T>
    : never;

// A tagged value has no run-time form, so the value passes through.
export function toTagged<T extends TaggedBase>(value: TaggedSource<T>): T {
  return value as TaggedBase as T;
}
