import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { makeLoggedCommandRunner } from '../ci/make-logged-command-runner.ts';
import type { RunCommand } from '../ci/run-command.ts';

export interface AuditRun {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runLoggedCommand: RunCommand;

  readonly readText: (path: string) => Promise<string>;
}

// Runs the repo's own `audit` script when package.json defines one, and `bun audit` otherwise.
// Returns the command's exit code.
export async function runAudit(run: Readonly<AuditRun>): Promise<number> {
  const packageText = await run.readText(join(run.cwd, 'package.json'));

  const result = await run.runLoggedCommand(pickAuditCommand(packageText), {
    cwd: run.cwd,
    env: run.env,
  });

  return result.exitCode;
}

export function pickAuditCommand(packageText: string): string[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(packageText);
  } catch {
    return ['bun', 'audit'];
  }

  const scripts = isRecord(parsed) ? parsed['scripts'] : undefined;
  const audit = isRecord(scripts) ? scripts['audit'] : undefined;

  return typeof audit === 'string' && audit !== '' ? ['bun', 'run', 'audit'] : ['bun', 'audit'];
}

if (import.meta.main) {
  process.exitCode = await runAudit({
    cwd: process.cwd(),
    env: process.env,
    runLoggedCommand: makeLoggedCommandRunner({ stdout: process.stdout, stderr: process.stderr }),
    readText: (path) => readFile(path, 'utf8'),
  });
}
