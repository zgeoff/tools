import { expect, test } from 'bun:test';
import { findTestMemoryFailure } from './find-test-memory-failure.ts';

test.each([
  ['no growth', 20_000_000],
  ['growth of exactly the limit', 20_000_000 + 104_857_600],
])('it passes a test with %s', (_title, peakBytes) => {
  expect(
    findTestMemoryFailure({
      lane: 'unit',
      limitBytes: 104_857_600,
      startBytes: 20_000_000,
      peakBytes,
    }),
  ).toBeNull();
});

test('it names the growth, the limit and the lane of a test that grows past the limit', () => {
  expect(
    findTestMemoryFailure({
      lane: 'unit',
      limitBytes: 104_857_600,
      startBytes: 20_000_000,
      peakBytes: 20_000_000 + 327_155_712,
    }),
  ).toBe(
    'This test grew its process by 312 MiB, above the 100 MiB test memory limit of the unit lane. Reach what the test checks without building the whole input, such as with a size limit set low for the test; Bun keeps the memory a test frees, so the next tests run in a bigger process.',
  );
});

test('it rounds growth just past the limit up, so it never prints as equal to the limit', () => {
  expect(
    findTestMemoryFailure({
      lane: 'unit',
      limitBytes: 104_857_600,
      startBytes: 0,
      peakBytes: 104_861_696,
    }),
  ).toStartWith('This test grew its process by 100.1 MiB, above the 100 MiB test memory limit');
});

test('it gives a limit under one MiB in KiB', () => {
  expect(
    findTestMemoryFailure({
      lane: 'kiln',
      limitBytes: 524_288,
      startBytes: 0,
      peakBytes: 2_097_152,
    }),
  ).toStartWith(
    'This test grew its process by 2 MiB, above the 512 KiB test memory limit of the kiln lane.',
  );
});
