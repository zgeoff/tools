import type { ResolvedLane } from '../types.ts';
import {
  TEST_MEMORY_LANE_VARIABLE,
  TEST_MEMORY_LIMIT_VARIABLE,
  testMemoryPreloadPath,
} from './constants.ts';

export interface TestMemoryRun {
  readonly args: readonly string[];

  readonly environment: Readonly<Record<string, string>>;
}

// The bun test arguments and environment that load the preload which holds each test of the lane
// to its test memory limit.
export function buildTestMemoryRun(lane: ResolvedLane): TestMemoryRun {
  return {
    args: ['--preload', testMemoryPreloadPath],
    environment: {
      [TEST_MEMORY_LIMIT_VARIABLE]: String(lane.testMemoryBytes),
      [TEST_MEMORY_LANE_VARIABLE]: lane.name,
    },
  };
}
