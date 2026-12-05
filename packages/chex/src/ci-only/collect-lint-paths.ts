// The flags of oxlint that take no value.
const flagsWithoutValue =
  /^--(?:fix|fix-suggestions|fix-dangerously|quiet|silent|deny-warnings|no-ignore|type-aware|type-check|init|print-config|rules|version|help|disable-[a-z-]+-plugin|[a-z-]+-plugin)$/u;

// Returns the words of a lint's arguments that name a file or folder. A flag chex does not know
// may take the next word as its value, so that word is not a path.
export function collectLintPaths(args: readonly string[]): string[] {
  const paths: string[] = [];
  let afterTerminator = false;
  let skipNext = false;

  for (const arg of args) {
    if (skipNext) {
      skipNext = false;
    } else if (afterTerminator || !arg.startsWith('-')) {
      paths.push(arg);
    } else if (arg === '--') {
      afterTerminator = true;
    } else if (!arg.includes('=') && !flagsWithoutValue.test(arg)) {
      skipNext = true;
    }
  }

  return paths;
}
