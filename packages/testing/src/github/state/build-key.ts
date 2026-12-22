// The map key of a record that a repo scopes. A NUL is in no repo name, branch or login.
export function buildKey(repo: string, name: string | number): string {
  return `${repo}\0${name}`;
}
