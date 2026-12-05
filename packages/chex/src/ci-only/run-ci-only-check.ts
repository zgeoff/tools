import { isCIOnlyAllowed } from './is-ci-only-allowed.ts';
import type { CIOnlyCheck } from './pick-ci-only-verdict.ts';
import { pickCIOnlyVerdict } from './pick-ci-only-verdict.ts';
import { canSeeCallerArgs, pickExtraArgs } from './pick-extra-args.ts';
import { pickScriptRuns } from './pick-script-runs.ts';
import { readScope } from './read-scope.ts';

export interface CIOnlyCheckOptions {
  readonly check: CIOnlyCheck;

  // The real command, which runs when the verdict allows it.
  readonly command: readonly string[];

  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;

  // Runs a command with this process's output streams, and returns its exit code.
  readonly runScript: (argv: readonly string[], cwd: string | undefined) => Promise<number>;

  readonly writeError: (text: string) => void;
}

// Returns 1 for a refusal, and otherwise the exit code of the command.
export async function runCIOnlyCheck(options: Readonly<CIOnlyCheckOptions>): Promise<number> {
  const extraArgs = pickExtraArgs(options.command, options.env['npm_lifecycle_script']);

  // bun run starts a script in the folder of its package.json. npm_package_json can name an outer
  // run's file, so the working folder is the one to trust.
  const scope = readScope({
    check: options.check,
    extraArgs,
    scriptFolder: options.cwd,
  });

  const verdict = isCIOnlyAllowed(options.env)
    ? { kind: 'allow' as const }
    : pickCIOnlyVerdict({
        canSeeArgs: canSeeCallerArgs(options.check, options.env['npm_lifecycle_script']),
        check: options.check,
        isInPackage: scope.isInPackage,
        isScoped: scope.isScoped,
      });

  if (verdict.kind === 'refuse') {
    options.writeError(`${verdict.message}\n`);

    return 1;
  }

  for (const run of pickScriptRuns({
    command: options.command,
    extraArgs,
    filterFolders: scope.filterFolders,
  })) {
    const exitCode = await options.runScript(run.argv, run.cwd);

    if (exitCode !== 0) {
      return exitCode;
    }
  }

  return 0;
}

export function runCIOnlyCommand(check: CIOnlyCheck, command: readonly string[]): Promise<number> {
  return runCIOnlyCheck({
    check,
    command,
    cwd: process.cwd(),
    env: process.env,
    runScript: (argv, cwd) =>
      Bun.spawn([...argv], {
        ...(cwd === undefined ? {} : { cwd }),
        stdio: ['inherit', 'inherit', 'inherit'],
      }).exited,
    writeError: (text) => {
      process.stderr.write(text);
    },
  });
}
