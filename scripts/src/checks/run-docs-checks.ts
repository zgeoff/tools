import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { makeLoggedCommandRunner } from '../ci/make-logged-command-runner.ts';
import type { RunCommand } from '../ci/run-command.ts';

export interface DocsChecksRun {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runLoggedCommand: RunCommand;

  readonly probeFile: (path: string) => Promise<boolean>;

  readonly writeOutput: (text: string) => void;
}

// Runs the docs checks, with the vision check only in a repo that has docs/vision.md. Returns
// chex's exit code.
export async function runDocsChecks(run: Readonly<DocsChecksRun>): Promise<number> {
  const chex = run.env['CHEX'] ?? '';

  if (chex === '') {
    run.writeOutput('::error::the docs step needs CHEX\n');

    return 1;
  }

  const hasVision = await run.probeFile(join(run.cwd, 'docs', 'vision.md'));

  const result = await run.runLoggedCommand(['bun', 'x', chex, ...pickDocsChecks(hasVision)], {
    cwd: run.cwd,
    env: run.env,
  });

  return result.exitCode;
}

export function pickDocsChecks(hasVision: boolean): string[] {
  const checks = ['prose', 'length', 'links', 'readmes', 'skill'];

  return hasVision ? [...checks, 'vision'] : checks;
}

async function probeFile(path: string): Promise<boolean> {
  try {
    await access(path);

    return true;
  } catch {
    return false;
  }
}

if (import.meta.main) {
  process.exitCode = await runDocsChecks({
    cwd: process.cwd(),
    env: process.env,
    runLoggedCommand: makeLoggedCommandRunner({ stdout: process.stdout, stderr: process.stderr }),
    probeFile,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
