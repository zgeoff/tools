import { runCheckedCommand } from '../../ci/run-checked-command.ts';
import type { RunCommand } from '../../ci/run-command.ts';

// The text of sync/repos.json at the tip of main, as the checkout last fetched it. Both sync paths
// read the registry here, so a repo has one writer whichever commit a run syncs.
export async function readMainRegistry(
  runCommandWith: RunCommand,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string> {
  const shown = await runCheckedCommand(
    runCommandWith,
    ['git', 'show', 'origin/main:sync/repos.json'],
    { cwd, env },
  );

  return shown.stdout;
}
