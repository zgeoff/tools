const builtInFlags = ['--help', '--version', '-h', '-v'];

// gunshi reads `--help=false` as no call for help and runs the command, or prints the usage of a
// group. The flag as typed, without its dashes, when a word before `--` gives one of gunshi's own
// flags a value.
export function findValuedBuiltInFlag(argv: readonly string[]): string | undefined {
  const terminator = argv.indexOf('--');
  const words = terminator === -1 ? argv : argv.slice(0, terminator);

  return builtInFlags
    .find((flag) => words.some((word) => word.startsWith(`${flag}=`)))
    ?.replace(/^-+/v, '');
}
