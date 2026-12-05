import { TEST_MEMORY_LANE_VARIABLE, TEST_MEMORY_LIMIT_VARIABLE } from './constants.ts';

export interface TestMemorySettings {
  readonly lane: string;

  readonly limitBytes: number;
}

export function parseTestMemorySettings(
  environment: Readonly<Record<string, string | undefined>>,
): TestMemorySettings | null {
  const lane = environment[TEST_MEMORY_LANE_VARIABLE];
  const limit = environment[TEST_MEMORY_LIMIT_VARIABLE];

  if (lane === undefined || lane === '' || limit === undefined || !/^[1-9]\d*$/u.test(limit)) {
    return null;
  }

  return { lane, limitBytes: Number(limit) };
}
