import { expect, test } from 'bun:test';
import { pickTestMemoryOutcome } from './pick-test-memory-outcome.ts';

test.each([
  ['no growth', 20_000_000],
  ['growth of exactly the limit', 20_000_000 + 104_857_600],
])('it passes a test with %s', (_title, peakBytes) => {
  expect(
    pickTestMemoryOutcome({
      lane: 'unit',
      limitBytes: 104_857_600,
      startBytes: 20_000_000,
      peakBytes,
    }),
  ).toStrictEqual({ kind: 'within' });
});

test.each([
  ['just past the limit', 104_861_696],
  ['of exactly twice the limit', 209_715_200],
])('it warns of a test with growth %s', (_title, peakBytes) => {
  expect(
    pickTestMemoryOutcome({ lane: 'unit', limitBytes: 104_857_600, startBytes: 0, peakBytes }),
  ).toStrictEqual({
    kind: 'warning',
    message: expect.stringMatching(
      /^This test grew its process by [\d.]+ MiB, above the 100 MiB test memory limit of the unit lane\. rig fails a test that grows past 200 MiB\. Reach what the test checks/u,
    ),
  });
});

test('it fails a test that grows past twice the limit, naming the growth, both sizes and the lane', () => {
  expect(
    pickTestMemoryOutcome({
      lane: 'unit',
      limitBytes: 104_857_600,
      startBytes: 20_000_000,
      peakBytes: 20_000_000 + 327_155_712,
    }),
  ).toStrictEqual({
    kind: 'failure',
    message:
      'This test grew its process by 312 MiB, above the 100 MiB test memory limit of the unit lane, and past 200 MiB, where rig fails it. Reach what the test checks without building the whole input, such as with a size limit set low for the test; Bun keeps the memory a test frees, so the next tests run in a bigger process.',
  });
});

test('it rounds growth just past the limit up, so it never prints as equal to the limit', () => {
  expect(
    pickTestMemoryOutcome({
      lane: 'unit',
      limitBytes: 104_857_600,
      startBytes: 0,
      peakBytes: 104_861_696,
    }),
  ).toStrictEqual({
    kind: 'warning',
    message: expect.stringMatching(
      /^This test grew its process by 100\.1 MiB, above the 100 MiB test memory limit/u,
    ),
  });
});

test('it gives a limit under one MiB and the growth in KiB', () => {
  expect(
    pickTestMemoryOutcome({
      lane: 'kiln',
      limitBytes: 524_288,
      startBytes: 0,
      peakBytes: 2_097_152,
    }),
  ).toStrictEqual({
    kind: 'failure',
    message: expect.stringMatching(
      /^This test grew its process by 2048 KiB, above the 512 KiB test memory limit of the kiln lane, and past 1 MiB,/u,
    ),
  });
});

test('it never prints a warning growth above twice a limit that is no whole MiB', () => {
  expect(
    pickTestMemoryOutcome({
      lane: 'unit',
      limitBytes: 1300 * 1024,
      startBytes: 0,
      peakBytes: 2600 * 1024,
    }),
  ).toStrictEqual({
    kind: 'warning',
    message: expect.stringMatching(
      /^This test grew its process by 2600 KiB, above the 1300 KiB test memory limit of the unit lane\. rig fails a test that grows past 2600 KiB\./u,
    ),
  });
});
