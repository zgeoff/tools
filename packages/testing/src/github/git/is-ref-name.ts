// Two dots, "@{", a space, an ASCII control character and the characters git's revision syntax
// takes. git allows the control characters above ASCII, so this is not \p{Cc}.
// oxlint-disable-next-line no-control-regex -- git refuses exactly these characters
const forbidden = /\.\.|@\{|[\u{0}-\u{1F}\u{7F} ~^:?*[\\]/u;

// Whether git accepts the name of a branch, by the rules of `git check-ref-format`.
export function isRefName(name: string): boolean {
  const parts = name.split('/');

  return (
    !forbidden.test(name) &&
    !name.endsWith('.') &&
    parts.every((part) => part !== '' && !part.startsWith('.') && !part.endsWith('.lock'))
  );
}
