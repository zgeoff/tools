import { expect, test } from 'bun:test';
import { parseMemoryStatus } from './parse-memory-status.ts';

test('it reads the resident and peak memory in bytes', () => {
  const status = [
    'Name:\tbun',
    'VmPeak:\t 9000000 kB',
    'VmHWM:\t  329344 kB',
    'VmRSS:\t  20224 kB',
    'Threads:\t12',
    '',
  ].join('\n');

  expect(parseMemoryStatus(status)).toStrictEqual({
    rssBytes: 20_709_376,
    peakBytes: 337_248_256,
  });
});

test.each([
  ['no VmHWM line', 'Name:\tbun\nVmRSS:\t  20224 kB\n'],
  ['no VmRSS line', 'Name:\tbun\nVmHWM:\t  20224 kB\n'],
  ['a VmRSS line in another unit', 'VmHWM:\t  20224 kB\nVmRSS:\t  20 MB\n'],
])('it reads nothing from a status with %s', (_title, status) => {
  expect(parseMemoryStatus(status)).toBeNull();
});
