export function hasRepeatedField(
  form: Readonly<URLSearchParams>,
  names: readonly string[],
): boolean {
  return names.some((name) => form.getAll(name).length > 1);
}
