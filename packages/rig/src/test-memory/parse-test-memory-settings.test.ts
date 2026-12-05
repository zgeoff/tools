import { expect, test } from 'bun:test';
import { parseTestMemorySettings } from './parse-test-memory-settings.ts';

test('it reads the lane and its limit in bytes', () => {
  expect(
    parseTestMemorySettings({
      RIG_TEST_MEMORY_LIMIT_BYTES: '104857600',
      RIG_TEST_MEMORY_LANE: 'unit',
    }),
  ).toStrictEqual({ lane: 'unit', limitBytes: 104_857_600 });
});

test.each([
  ['no limit', { RIG_TEST_MEMORY_LANE: 'unit' }],
  ['no lane', { RIG_TEST_MEMORY_LIMIT_BYTES: '104857600' }],
  ['an empty lane', { RIG_TEST_MEMORY_LIMIT_BYTES: '104857600', RIG_TEST_MEMORY_LANE: '' }],
  ['a limit of 0', { RIG_TEST_MEMORY_LIMIT_BYTES: '0', RIG_TEST_MEMORY_LANE: 'unit' }],
  ['a limit with a unit', { RIG_TEST_MEMORY_LIMIT_BYTES: '100M', RIG_TEST_MEMORY_LANE: 'unit' }],
])('it reads nothing from an environment with %s', (_title, environment) => {
  expect(parseTestMemorySettings(environment)).toBeNull();
});
