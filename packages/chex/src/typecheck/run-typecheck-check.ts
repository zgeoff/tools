import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord, readOptionalText } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { readBranchFiles } from '../branch/read-branch-files.ts';
import type { RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';
import type { BranchFiles, TypecheckScope, WorkspacePackage } from './pick-typecheck-plan.ts';
import { pickTypecheckPlan } from './pick-typecheck-plan.ts';

export interface TypecheckCheckOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;

  // Runs a command with this process's output streams, and returns its exit code.
  readonly runScript: (
    argv: readonly string[],
    env: Readonly<Record<string, string | undefined>>,
  ) => Promise<number>;

  readonly writeOutput: (text: string) => void;
}

// Returns the exit code of the typecheck it runs, and 0 when it skips.
export async function runTypecheckCheck(options: Readonly<TypecheckCheckOptions>): Promise<number> {
  const script = await readTypecheckScript(options.cwd);

  const plan = pickTypecheckPlan({
    branchFiles: readTypecheckBranchFiles(options),
    script,
    scope: await readTypecheckScope(options, script),
  });

  return match(plan)
    .with({ kind: 'skip' }, (skip) => {
      options.writeOutput(`typecheck: skipped, because ${skip.reason}\n`);

      return Promise.resolve(0);
    })
    .with({ kind: 'whole' }, (whole) => {
      options.writeOutput(`typecheck: the whole repo, because ${whole.reason}\n`);

      return options.runScript(['bun', 'run', 'typecheck'], options.env);
    })
    .with({ kind: 'scoped' }, (scoped) => {
      options.writeOutput(
        `typecheck: ${scoped.packageNames.join(', ')} and the packages that depend on them\n`,
      );

      // bun run puts the repo's node_modules/.bin on the PATH of a script, so this run does too.
      const searchPath = [join(options.cwd, 'node_modules/.bin'), options.env['PATH']]
        .filter((entry) => entry !== undefined && entry !== '')
        .join(':');

      return options.runScript(['sh', '-c', scoped.command], {
        ...options.env,
        PATH: searchPath,
      });
    })
    .exhaustive();
}

async function readTypecheckScript(cwd: string): Promise<string | null> {
  const text = await readOptionalText(join(cwd, 'package.json'));

  if (text === undefined) {
    return null;
  }

  const manifest: unknown = JSON.parse(text);
  const scripts = isRecord(manifest) ? manifest['scripts'] : undefined;
  const typecheck = isRecord(scripts) ? scripts['typecheck'] : undefined;

  return typeof typecheck === 'string' ? typecheck : null;
}

// A deleted file can break the files that import it, so the list keeps deletions.
function readTypecheckBranchFiles(options: Readonly<TypecheckCheckOptions>): BranchFiles {
  try {
    return {
      kind: 'read',
      files: readBranchFiles({ ...options, withDeleted: true }),
    };
  } catch (error) {
    return {
      kind: 'unread',
      reason: `chex cannot read the branch's files: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

async function readTypecheckScope(
  options: Readonly<TypecheckCheckOptions>,
  script: string | null,
): Promise<TypecheckScope> {
  if (script === null || !script.includes('turbo')) {
    return { kind: 'none', reason: 'the typecheck script does not run turbo' };
  }

  const turboPath = join(options.cwd, 'node_modules/.bin/turbo');

  if (!existsSync(turboPath)) {
    return { kind: 'none', reason: 'turbo is not installed' };
  }

  const globalDependencies = await readGlobalDependencies(options.cwd);

  if (globalDependencies === null) {
    return { kind: 'none', reason: "chex cannot read turbo.json's globalDependencies" };
  }

  const packages = readTurboPackages(options, turboPath);

  if (packages === null) {
    return { kind: 'none', reason: 'turbo ls cannot list the workspace packages' };
  }

  if (packages.length < 2) {
    return { kind: 'none', reason: 'the repo has one package' };
  }

  return { kind: 'turbo', packages, globalDependencies };
}

async function readGlobalDependencies(cwd: string): Promise<string[] | null> {
  const text = await readOptionalText(join(cwd, 'turbo.json'));

  if (text === undefined) {
    return [];
  }

  try {
    const config: unknown = Bun.JSONC.parse(text);
    const entries = isRecord(config) ? (config['globalDependencies'] ?? []) : null;

    return Array.isArray(entries) && entries.every((entry) => typeof entry === 'string')
      ? entries
      : null;
  } catch {
    return null;
  }
}

function readTurboPackages(
  options: Readonly<TypecheckCheckOptions>,
  turboPath: string,
): WorkspacePackage[] | null {
  const result = options.runProgram([turboPath, 'ls', '--output=json'], {
    cwd: options.cwd,
    env: options.env,
  });

  if (result.exitCode !== 0) {
    return null;
  }

  try {
    const listing: unknown = JSON.parse(result.stdout);
    const packages = isRecord(listing) ? listing['packages'] : undefined;
    const items = isRecord(packages) ? packages['items'] : undefined;

    if (!Array.isArray(items)) {
      return null;
    }

    const parsed = items.flatMap((item: unknown) =>
      isRecord(item) && typeof item['name'] === 'string' && typeof item['path'] === 'string'
        ? [{ name: item['name'], path: item['path'].replace(/\/$/u, '') }]
        : [],
    );

    return parsed.length === items.length ? parsed : null;
  } catch {
    return null;
  }
}

// Returns the exit code: the typecheck's own, 0 when it skips, and 2 when it cannot run.
export async function runTypecheckCommand(): Promise<number> {
  try {
    return await runTypecheckCheck({
      cwd: process.cwd(),
      env: process.env,
      runProgram,
      runScript: (argv, env) =>
        Bun.spawn([...argv], { env: { ...env }, stdio: ['inherit', 'inherit', 'inherit'] }).exited,
      writeOutput: (text) => {
        process.stdout.write(text);
      },
    });
  } catch (error) {
    process.stderr.write(`typecheck: ${error instanceof Error ? error.message : String(error)}\n`);

    return 2;
  }
}
