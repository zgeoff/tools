import { makeLoggedCommandRunner } from '../ci/make-logged-command-runner.ts';
import type { RunCommand } from '../ci/run-command.ts';

export interface DocsChecksRun {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runLoggedCommand: RunCommand;

  readonly writeOutput: (text: string) => void;
}

// Runs the docs checks. Returns chex's exit code.
export async function runDocsChecks(run: Readonly<DocsChecksRun>): Promise<number> {
  const chex = run.env['CHEX'] ?? '';

  if (chex === '') {
    run.writeOutput('::error::the docs step needs CHEX\n');

    return 1;
  }

  const result = await run.runLoggedCommand(
    ['bun', 'x', chex, 'prose', 'length', 'links', 'readmes', 'skill'],
    {
      cwd: run.cwd,
      env: run.env,
    },
  );

  return result.exitCode;
}

if (import.meta.main) {
  process.exitCode = await runDocsChecks({
    cwd: process.cwd(),
    env: process.env,
    runLoggedCommand: makeLoggedCommandRunner({ stdout: process.stdout, stderr: process.stderr }),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
