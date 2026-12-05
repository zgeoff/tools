export interface TestMemoryReading {
  readonly lane: string;

  readonly limitBytes: number;

  readonly startBytes: number;

  readonly peakBytes: number;
}

// The message for a test that grew its process past the lane's limit, or null for one within it.
export function findTestMemoryFailure(reading: TestMemoryReading): string | null {
  const growthBytes = reading.peakBytes - reading.startBytes;

  if (growthBytes <= reading.limitBytes) {
    return null;
  }

  return `This test grew its process by ${formatGrowth(growthBytes)}, above the ${formatSize(reading.limitBytes)} test memory limit of the ${reading.lane} lane. Reach what the test checks without building the whole input, such as with a size limit set low for the test; Bun keeps the memory a test frees, so the next tests run in a bigger process.`;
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
