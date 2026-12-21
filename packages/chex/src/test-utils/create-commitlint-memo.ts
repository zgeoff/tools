import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import type { ProgramOptions, ProgramResult, RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';

const results = new Map<string, ProgramResult>();

// Runs commitlint once per binary, node, NODE_ variables, arguments and message in this test
// process, and answers a repeat from memory: one start takes about 430 ms of CPU. It keeps only a
// verdict, and runs any other program each time.
export function createCommitlintMemo(): RunProgram {
  return (argv, options) => {
    const [program, ...args] = argv;

    if (program === undefined || basename(program) !== 'commitlint') {
      return runProgram(argv, options);
    }

    const key = JSON.stringify([
      realpathSync(program),
      readNodeInputs(options),
      args,
      options.stdin ?? '',
    ]);

    const known = results.get(key);

    if (known !== undefined) {
      return known;
    }

    const result = runProgram(argv, options);

    if (isVerdict(result)) {
      results.set(key, result);
    }

    return result;
  };
}

// A NODE_ variable can name a path relative to the folder commitlint starts in.
function readNodeInputs(options: Readonly<ProgramOptions>): readonly unknown[] {
  const node = Bun.which('node', { PATH: options.env['PATH'] ?? '', cwd: options.cwd });

  const nodeVariables = Object.entries(options.env)
    .filter(([name]) => name.startsWith('NODE_'))
    .toSorted(([left], [right]) => left.localeCompare(right));

  return [
    node === null ? null : realpathSync(node),
    nodeVariables,
    nodeVariables.length === 0 ? null : options.cwd,
  ];
}

// commitlint exits 0 for a message it accepts, and 1 with a line per problem for one it refuses;
// any other exit, or 1 with no problem line, is a start that failed.
function isVerdict(result: ProgramResult): boolean {
  return (
    result.exitCode === 0 || (result.exitCode === 1 && /^✖\s+.+ \[[\w-]+\]$/mu.test(result.stdout))
  );
}
