import { updateEnv } from '@zgeoff/testing';
import type { Harness } from '../harness.ts';
import { readRepoContext } from '../read-repo-context.ts';
import { runSkillGate } from '../skill-gate/run-skill-gate.ts';
import type { HookResult } from '../types.ts';

// Runs the skill gate in this test process, with the context that runAgentHook builds from a
// payload and an environment. runSkillGate sets GIT_OPTIONAL_LOCKS in this process, so this records
// that variable's original with updateEnv, for the test preload to put back.
export interface RunSkillGateInProcessOptions {
  readonly harness: Harness;
  readonly payload: unknown;
  readonly env: Readonly<Record<string, string>>;
}

export async function runSkillGateInProcess(
  options: RunSkillGateInProcessOptions,
): Promise<HookResult> {
  updateEnv('GIT_OPTIONAL_LOCKS', process.env['GIT_OPTIONAL_LOCKS']);

  const context = await readRepoContext(options);

  return runSkillGate(options.payload, context);
}
