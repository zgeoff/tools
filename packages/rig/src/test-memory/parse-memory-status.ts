export interface MemoryStatus {
  readonly rssBytes: number;

  readonly peakBytes: number;
}

// /proc/self/status gives VmRSS and VmHWM in kB, which the kernel means as KiB.
export function parseMemoryStatus(text: string): MemoryStatus | null {
  const rssKiB = findKiBField(text, 'VmRSS');
  const peakKiB = findKiBField(text, 'VmHWM');

  if (rssKiB === null || peakKiB === null) {
    return null;
  }

  return { rssBytes: rssKiB * 1024, peakBytes: peakKiB * 1024 };
}

function findKiBField(text: string, field: string): number | null {
  const line = text.split('\n').find((candidate) => candidate.startsWith(`${field}:`));
  const parsed = line === undefined ? null : /^\w+:\s+(?<kib>\d+) kB$/u.exec(line.trimEnd());
  const kib = parsed?.groups?.['kib'];

  return kib === undefined ? null : Number(kib);
}
