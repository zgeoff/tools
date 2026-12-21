import { realpathSync } from 'node:fs';
import { basename } from 'node:path';
import type { ProgramResult, RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';

const results = new Map<string, ProgramResult>();

// Runs commitlint once per binary, arguments and message in this test process, and answers a repeat
// from memory, because one start takes about 430 ms of CPU and its answer depends on nothing else.
// Runs any other program each time.
export function createCommitlintMemo(): RunProgram {
  return (argv, options) => {
    const [program, ...args] = argv;

    if (program === undefined || basename(program) !== 'commitlint') {
      return runProgram(argv, options);
    }

    const key = JSON.stringify([realpathSync(program), args, options.stdin ?? '']);
    const known = results.get(key);

    if (known !== undefined) {
      return known;
    }

    const result = runProgram(argv, options);

    results.set(key, result);

    return result;
  };
}
