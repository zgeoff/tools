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
// busy host.
const failureFactor = 2;

export function pickTestMemoryOutcome(reading: TestMemoryReading): TestMemoryOutcome {
  const growthBytes = reading.peakBytes - reading.startBytes;
  const failureBytes = reading.limitBytes * failureFactor;

  if (growthBytes <= reading.limitBytes) {
    return { kind: 'within' };
  }

  const unit = pickSizeUnit(reading.limitBytes);
  const growth = `This test grew its process by ${formatGrowth(growthBytes, unit)}, above the ${formatSize(reading.limitBytes)} test memory limit of the ${reading.lane} lane`;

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

interface SizeUnit {
  readonly bytes: number;

  readonly name: string;
}

const units: readonly SizeUnit[] = [
  { bytes: 1024 ** 2, name: 'MiB' },
  { bytes: 1024, name: 'KiB' },
  { bytes: 1, name: 'bytes' },
];

// The largest unit that divides the size, so the limit and twice it print exactly.
function pickSizeUnit(bytes: number): SizeUnit {
  return units.find((unit) => bytes % unit.bytes === 0) ?? { bytes: 1, name: 'bytes' };
}

// In the limit's unit, rounded up to a tenth, so growth past a size never prints as equal to it or
// below it, and growth at a size never prints above it.
function formatGrowth(bytes: number, unit: SizeUnit): string {
  return `${Math.ceil((bytes / unit.bytes) * 10) / 10} ${unit.name}`;
}

function formatSize(bytes: number): string {
  const unit = pickSizeUnit(bytes);

  return `${bytes / unit.bytes} ${unit.name}`;
}
