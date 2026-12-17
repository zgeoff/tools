import { readFileSync } from 'node:fs';
import { readDocPathspecs } from '../pr-body/read-doc-pathspecs.ts';
import { runProgram } from '../program/run-program.ts';
import type { PrCommandDeps } from './run-pr-command.ts';

export interface PrDepsLocation {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

// The deps of the chex bin: the real gh, git and files, in the folder chex runs from.
export function makePrDeps(location: Readonly<PrDepsLocation>): PrCommandDeps {
  return {
    cwd: location.cwd,
    env: location.env,
    runProgram,
    runGh: async (args, stdin) => {
      try {
        const child = Bun.spawn(['gh', ...args], {
          cwd: location.cwd,
          env: { ...location.env },
          stdin: stdin ?? 'inherit',
          stdout: 'inherit',
          stderr: 'inherit',
        });

        return await child.exited;
      } catch (error) {
        process.stderr.write(
          `chex: cannot run gh: ${error instanceof Error ? error.message : String(error)}\n`,
        );

        return 2;
      }
    },
    readFile: (path) => readFileSync(path, 'utf8'),
    readStdin: () => Bun.stdin.bytes(),
    readPathspecs: readDocPathspecs,
    writeError: (text) => {
      process.stderr.write(text);
    },
  };
}
