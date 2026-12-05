import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { runProgram as defaultRunProgram } from '../program/run-program.ts';
import type { RunProgram } from '../program/run-program.ts';
import type { CIOnlyCheck } from './pick-ci-only-verdict.ts';
import { pickCIOnlyVerdict } from './pick-ci-only-verdict.ts';
import { pickExtraArgs } from './pick-extra-args.ts';

export interface CIOnlyCheckOptions {
  readonly check: CIOnlyCheck;

  // The real command, which runs when the verdict allows it. Empty for a gate with no command.
  readonly command: readonly string[];

  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
  readonly runScript: (argv: readonly string[]) => Promise<number>;
  readonly writeError: (text: string) => void;
}

// Returns 1 for a refusal, and otherwise the exit code of the command, or 0 with none.
export function runCIOnlyCheck(options: Readonly<CIOnlyCheckOptions>): Promise<number> {
  const verdict = pickCIOnlyVerdict({
    check: options.check,
    env: options.env,
    extraArgs: pickExtraArgs(options.command, options.env['npm_lifecycle_script']),
    isInPackage: probeInPackage(options),
    hasCommand: options.command.length > 0,
  });

  if (verdict.kind === 'refuse') {
    options.writeError(`${verdict.message}\n`);

    return Promise.resolve(1);
  }

  return options.command.length === 0 ? Promise.resolve(0) : options.runScript(options.command);
}

// bun run starts a script in the folder of its package.json, which npm_package_json names.
function probeInPackage(options: Readonly<CIOnlyCheckOptions>): boolean {
  const manifest = options.env['npm_package_json'];

  if (manifest === undefined) {
    return false;
  }

  const result = options.runProgram(['git', 'rev-parse', '--show-toplevel'], {
    cwd: dirname(manifest),
    env: options.env,
  });

  return (
    result.exitCode === 0 && realpathSync(result.stdout.trim()) !== realpathSync(dirname(manifest))
  );
}

export function runCIOnlyCommand(check: CIOnlyCheck, command: readonly string[]): Promise<number> {
  return runCIOnlyCheck({
    check,
    command,
    env: process.env,
    runProgram: defaultRunProgram,
    runScript: (argv) => Bun.spawn([...argv], { stdio: ['inherit', 'inherit', 'inherit'] }).exited,
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}
