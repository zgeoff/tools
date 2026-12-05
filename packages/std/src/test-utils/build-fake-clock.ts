import type { Clock } from '../clock/system-clock.ts';

export interface FakeClock extends Pick<Clock, 'now' | 'sleep'> {
  // Moves time forward, wakes each sleep that falls due, and lets the woken code run.
  readonly advance: (delayMs: number) => Promise<void>;

  // Counts the sleeps that neither elapsed nor were cancelled.
  readonly countPendingSleeps: () => number;
}

interface PendingSleep {
  readonly dueAtMs: number;
  readonly wake: () => void;
}

export function buildFakeClock(startMs: number): FakeClock {
  let nowMs = startMs;

  const pending = new Set<PendingSleep>();

  return {
    now: () => nowMs,

    sleep: (delayMs, signal) =>
      new Promise<void>((resolve) => {
        if (signal?.aborted === true) {
          resolve();

          return;
        }

        const sleep: PendingSleep = {
          dueAtMs: nowMs + Math.max(0, delayMs),
          wake: () => {
            pending.delete(sleep);
            signal?.removeEventListener('abort', sleep.wake);
            resolve();
          },
        };

        pending.add(sleep);
        signal?.addEventListener('abort', sleep.wake, { once: true });
      }),

    advance: async (delayMs) => {
      nowMs += delayMs;

      const due = [...pending].filter((sleep) => sleep.dueAtMs <= nowMs);

      for (const sleep of due.toSorted((first, second) => first.dueAtMs - second.dueAtMs)) {
        sleep.wake();
      }

      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    },

    countPendingSleeps: () => pending.size,
  };
}
