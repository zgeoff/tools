import type { URLOutcome } from '../ci/download-step-scripts.ts';

export interface OutageURLReader {
  readonly readURL: (url: string) => Promise<URLOutcome>;

  readonly wait: (delayMs: number) => Promise<void>;
}

export function makeOutageURLReader(
  outageMs: number,
  readURL: (url: string) => Promise<URLOutcome>,
): OutageURLReader {
  let waitedMs = 0;

  return {
    readURL: (url) =>
      waitedMs < outageMs ? Promise.resolve({ kind: 'failed', reason: 'HTTP 503' }) : readURL(url),
    wait: (delayMs) => {
      waitedMs += delayMs;

      return Promise.resolve();
    },
  };
}
