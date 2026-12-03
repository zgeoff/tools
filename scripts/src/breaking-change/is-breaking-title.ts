// A Conventional Commit title marks a breaking change with a `!` before the colon.
export function isBreakingTitle(title: string): boolean {
  return /^[a-z]+(?:\([^)]*\))?!:/u.test(title);
}
