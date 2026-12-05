// The options of `bun test` that take a value. Given without `=`, such an option takes the next
// argument, which can be the one test file, and leaves bun test to find every test.
export const valueOptions: ReadonlySet<string> = new Set([
  '-t',
  '--test-name-pattern',
  '--preload',
  '-r',
  '--rerun-each',
  '--retry',
  '--seed',
  '--max-concurrency',
  '--parallel-delay',
  '--shard',
  '--path-ignore-patterns',
  '--coverage-reporter',
  '--coverage-dir',
  '--reporter',
  '--reporter-outfile',
  '-c',
  '--config',
  '--env-file',
  '--tsconfig-override',
  '--timings',
]);

// A test name pattern can start with a dash, so the option takes whatever follows it.
const patternOptions: ReadonlySet<string> = new Set(['-t', '--test-name-pattern']);

// Turns `-t first` into `-t=first`, so the arguments that follow name only paths. An option with
// no value after it stays as it is, and so does any option but a test name pattern with another
// option after it.
export function joinValueOptions(args: readonly string[]): readonly string[] {
  const joined: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const value = args[index + 1];

    if (
      arg !== undefined &&
      valueOptions.has(arg) &&
      value !== undefined &&
      (patternOptions.has(arg) || !value.startsWith('-'))
    ) {
      joined.push(`${arg}=${value}`);

      index += 1;
    } else if (arg !== undefined) {
      joined.push(arg);
    }
  }

  return joined;
}
