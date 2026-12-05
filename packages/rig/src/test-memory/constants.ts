import { join } from 'node:path';

export const TEST_MEMORY_LIMIT_VARIABLE = 'RIG_TEST_MEMORY_LIMIT_BYTES';
export const TEST_MEMORY_LANE_VARIABLE = 'RIG_TEST_MEMORY_LANE';
export const testMemoryPreloadPath = join(import.meta.dir, 'test-memory-preload.ts');
