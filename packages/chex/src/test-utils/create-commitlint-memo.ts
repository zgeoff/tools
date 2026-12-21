import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import type { ProgramOptions, ProgramResult, RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';

const results = new Map<string, ProgramResult>();

// Runs commitlint once per binary, node, NODE_ variables, arguments and message in this test
// process, and answers a repeat from memory: one start takes about 430 ms of CPU. It never keeps a
// run that failed to lint, exit above 1, and runs any other program each time.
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

    if (result.exitCode <= 1) {
      results.set(key, result);
    }

    return result;
  };
}

function readNodeInputs(options: Readonly<ProgramOptions>): readonly unknown[] {
  const node = Bun.which('node', { PATH: options.env['PATH'] ?? '' });

  return [
    node === null ? null : realpathSync(node),
    Object.entries(options.env)
      .filter(([name]) => name.startsWith('NODE_'))
      .toSorted(([left], [right]) => left.localeCompare(right)),
  ];
}
