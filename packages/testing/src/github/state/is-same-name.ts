// GitHub ignores the case of an owner, a repo name, a login and a status context.
export function isSameName(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}
