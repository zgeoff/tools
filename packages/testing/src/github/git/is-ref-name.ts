// Two dots, "@{", a space, a control character and the characters git's revision syntax takes.
const forbidden = /\.\.|@\{|[\p{Cc} ~^:?*[\\]/u;

// Whether git accepts the name of a branch, by the rules of `git check-ref-format`.
export function isRefName(name: string): boolean {
  const parts = name.split('/');

  return (
    !forbidden.test(name) &&
    !name.endsWith('.') &&
    parts.every((part) => part !== '' && !part.startsWith('.') && !part.endsWith('.lock'))
  );
}
