export interface TestMemoryReading {
  readonly lane: string;

  readonly limitBytes: number;

  readonly startBytes: number;

  readonly peakBytes: number;
}

export type TestMemoryOutcome =
  | { readonly kind: 'within' }
  | { readonly kind: 'warning'; readonly message: string }
  | { readonly kind: 'failure'; readonly message: string };

// The reading counts garbage the collector has not freed yet, so the same test reads higher on a
// busy host. A test past the limit gets a warning, and only one past twice the limit fails.
const failureFactor = 2;

export function pickTestMemoryOutcome(reading: TestMemoryReading): TestMemoryOutcome {
  const growthBytes = reading.peakBytes - reading.startBytes;
  const failureBytes = reading.limitBytes * failureFactor;

  if (growthBytes <= reading.limitBytes) {
    return { kind: 'within' };
  }

  const growth = `This test grew its process by ${formatGrowth(growthBytes)}, above the ${formatSize(reading.limitBytes)} test memory limit of the ${reading.lane} lane`;

  const advice =
    'Reach what the test checks without building the whole input, such as with a size limit set low for the test; Bun keeps the memory a test frees, so the next tests run in a bigger process.';

  if (growthBytes <= failureBytes) {
    return {
      kind: 'warning',
      message: `${growth}. rig fails a test that grows past ${formatSize(failureBytes)}. ${advice}`,
    };
  }

  return {
    kind: 'failure',
    message: `${growth}, and past ${formatSize(failureBytes)}, where rig fails it. ${advice}`,
  };
}

const kibibyte = 1024;
const mebibyte = 1024 ** 2;

// Rounded up, so growth just past the limit never prints as equal to it.
function formatGrowth(bytes: number): string {
  return bytes < mebibyte
    ? `${Math.ceil(bytes / kibibyte)} KiB`
    : `${Math.ceil((bytes / mebibyte) * 10) / 10} MiB`;
}

// The limit prints exactly, in the largest unit that divides it.
function formatSize(bytes: number): string {
  if (bytes % mebibyte === 0) {
    return `${bytes / mebibyte} MiB`;
  }

  return bytes % kibibyte === 0 ? `${bytes / kibibyte} KiB` : `${bytes} bytes`;
}
