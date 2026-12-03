import { onTestFinished } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { CommandResult } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';

export interface ScriptRun {
  // An empty working folder, inside the checkout so that git ignores it. Put stub programs in it:
  // it comes first on the script's PATH.
  readonly directory: string;

  // Runs the script as `bun <script>` from the folder, with this env and the PATH only.
  readonly runScript: (env: Readonly<Record<string, string>>) => Promise<CommandResult>;
}

// Prepares a run of a step script as the workflow runs it, through its entry point, and removes
// the folder when the test ends.
export async function createScriptRun(scriptPath: string): Promise<ScriptRun> {
  const directory = await mkdtemp(
    join(dirname(scriptPath), `.test-run-${basename(scriptPath, '.ts')}-`),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return {
    directory,
    runScript: (env) =>
      runCommand(['bun', scriptPath], {
        cwd: directory,
        env: { PATH: `${directory}:${process.env['PATH'] ?? ''}`, ...env },
      }),
  };
}
