// The files of @zgeoff/std that hold a type assertion. The tools repo alone may switch off
// typescript/consistent-type-assertions for these. @zgeoff/oxlint-config holds the same list, and a
// test keeps the two equal.
export const stdHelperPaths: readonly string[] = [
  'packages/std/src/objects/build-path-proxy.ts',
  'packages/std/src/objects/merge-deep.ts',
  'packages/std/src/types/machine-types.ts',
  'packages/std/src/types/to-exact-optional.ts',
  'packages/std/src/types/to-readonly-deep.ts',
  'packages/std/src/types/to-rows.ts',
  'packages/std/src/types/to-tagged.ts',
];
