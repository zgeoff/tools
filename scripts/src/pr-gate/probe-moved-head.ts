import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';

export interface MovedHeadProbe {
  readonly runCommand: RunCommand;

  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;
}

// Returns true when the pull request's head is no longer the commit this run tested, so a step
// that would write to the pull request must write nothing.
export async function probeMovedHead(probe: Readonly<MovedHeadProbe>): Promise<boolean> {
  const repo = probe.env['REPO'] ?? '';
  const prNumber = probe.env['PR_NUMBER'] ?? '';
  const runSha = probe.env['RUN_SHA'] ?? '';

  const result = await runCheckedCommand(
    probe.runCommand,
    ['gh', 'api', `repos/${repo}/pulls/${prNumber}`, '--jq', '.head.sha'],
    { cwd: probe.cwd, env: probe.env },
  );

  return runSha === '' || result.stdout.trim() !== runSha;
}
