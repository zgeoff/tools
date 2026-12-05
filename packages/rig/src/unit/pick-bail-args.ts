import { isAgentHostRun } from '../cli/is-agent-host-run.ts';

// A hook that never settles fails every test in its file, one full timeout each, so an agent host
// stops at the first failure. CI runs every test, because a bail would hide the failures after the
// first. A caller's own --bail or --bail=<n> stays.
export function pickBailArgs(
  flags: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
): readonly string[] {
  return isAgentHostRun(environment) && !hasBailFlag(flags) ? ['--bail'] : [];
}

// A run bails when rig adds --bail or the caller passes one, so a failed run ends the runs after it.
export function isBailRun(
  flags: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  return hasBailFlag(flags) || isAgentHostRun(environment);
}

function hasBailFlag(flags: readonly string[]): boolean {
  return flags.some((flag) => flag === '--bail' || flag.startsWith('--bail='));
}
