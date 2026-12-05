import { buildTestMemoryRun } from '../test-memory/build-test-memory-run.ts';
import type { ResolvedLane } from '../types.ts';
import type { LaneHooks } from './lane-hooks.ts';

// The test memory limit wraps the run last, so no start hook or program can change it.
export function buildTestMemoryLaneHooks(hooks: LaneHooks, lane: ResolvedLane): LaneHooks {
  const testMemory = buildTestMemoryRun(lane);

  return {
    ...hooks,
    run: (testArgs, environment) =>
      hooks.run([...testMemory.args, ...testArgs], {
        ...environment,
        ...testMemory.environment,
      }),
  };
}
