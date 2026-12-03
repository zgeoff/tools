import type { RunCommand } from '../../ci/run-command.ts';
import { readCommitPinnedSources } from '../read-commit-pinned-sources.ts';

export interface ToolsCheckout {
  readonly runCommand: RunCommand;

  // The folder of the checkout of zgeoff/tools, which holds its whole history.
  readonly cwd: string;

  // The folder of the checkout of zgeoff/skills, with its whole history up to the last commit that
  // tools pinned, or null when the run has none. The retired-file cleanup alone reads it.
  readonly skillsCwd: string | null;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export type PinOrder = 'newer' | 'not-newer' | 'unknown';

// Whether the pin is a commit after the synced one. A pin that the checkout lacks is unknown.
export async function readPinOrder(
  checkout: ToolsCheckout,
  pin: string,
  commit: string,
): Promise<PinOrder> {
  if (pin === commit) {
    return 'not-newer';
  }

  const result = await checkout.runCommand(['git', 'merge-base', '--is-ancestor', commit, pin], {
    cwd: checkout.cwd,
    env: checkout.env,
  });

  // merge-base exits 1 when the commit is no ancestor, and above 1 when it lacks an object.
  if (result.exitCode > 1) {
    return 'unknown';
  }

  return result.exitCode === 0 ? 'newer' : 'not-newer';
}

// Whether a file that a pin decides differs between the pin and the synced commit, which is the only
// reason a sync pull request that moves nothing but pins opens.
export async function probePinnedSourcesChanged(
  checkout: ToolsCheckout,
  pin: string,
  commit: string,
): Promise<boolean> {
  const tools = {
    runCommand: checkout.runCommand,
    cwd: checkout.cwd,
    env: checkout.env,
    repository: '.',
  };

  const sources = new Set([
    ...(await readCommitPinnedSources({ ...tools, commit: pin })),
    ...(await readCommitPinnedSources({ ...tools, commit })),
  ]);

  const argv = ['git', 'diff', '--quiet', '--no-renames', pin, commit, '--', ...sources];

  const diff = await checkout.runCommand(argv, { cwd: checkout.cwd, env: checkout.env });

  if (diff.exitCode > 1) {
    throw new Error(`git diff of the pinned sources exited with ${diff.exitCode}: ${diff.stderr}`);
  }

  return diff.exitCode === 1;
}
