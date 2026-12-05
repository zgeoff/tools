import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { defineRig } from '../config/define-rig.ts';
import { buildTestMemoryRun } from './build-test-memory-run.ts';
import { testMemoryPreloadPath } from './constants.ts';

test('it loads the preload with the lane name and its test memory limit in bytes', () => {
  const lane = defineRig({ lanes: { kiln: { limit: '15s', testMemory: '2G' } } }).lanes.find(
    (candidate) => candidate.name === 'kiln',
  );

  invariant(lane, 'the config holds no kiln lane');

  expect(buildTestMemoryRun(lane)).toStrictEqual({
    args: ['--preload', testMemoryPreloadPath],
    environment: { RIG_TEST_MEMORY_LIMIT_BYTES: '2147483648', RIG_TEST_MEMORY_LANE: 'kiln' },
  });
});
