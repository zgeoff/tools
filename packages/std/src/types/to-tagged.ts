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

// The exported signature states the tagged type; the implementation hands the value on, since a
// tagged value has no runtime form.
export function toTagged<T extends TaggedBase>(value: TaggedSource<T>): T;

export function toTagged(value: unknown): unknown {
  return value;
}
