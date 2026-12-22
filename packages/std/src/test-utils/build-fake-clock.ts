import type { Clock } from '../clock/system-clock.ts';

export interface FakeClock extends Clock {
  // Moves time forward, wakes each sleep and fires each scheduled callback that falls due.
  readonly advance: (delayMs: number) => void;

  // Counts the sleeps that neither elapsed nor were cancelled.
  readonly countPendingSleeps: () => number;

  // Counts the scheduled callbacks that neither fired nor were cancelled.
  readonly countPendingCallbacks: () => number;
}

interface PendingTimer {
  readonly dueAtMs: number;
  readonly wake: () => void;
}

export function buildFakeClock(startMs: number): FakeClock {
  let nowMs = startMs;

  const pending = new Set<PendingTimer>();
  const callbacks = new Set<PendingTimer>();

  return {
    now: () => nowMs,

    schedule: (fire, delayMs) => {
      const callback: PendingTimer = {
        dueAtMs: nowMs + Math.max(0, delayMs),
        wake: () => {
          callbacks.delete(callback);

          fire();
        },
      };

      callbacks.add(callback);

      return () => {
        callbacks.delete(callback);
      };
    },

    sleep: (delayMs, signal) =>
      new Promise<void>((resolve) => {
        if (signal?.aborted === true) {
          resolve();

          return;
        }

        const sleep: PendingTimer = {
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

    advance: (delayMs) => {
      nowMs += delayMs;

      const due = [...pending, ...callbacks].filter((timer) => timer.dueAtMs <= nowMs);

      for (const timer of due.toSorted((first, second) => first.dueAtMs - second.dueAtMs)) {
        // An earlier timer of this move may have cancelled this one.
        if (pending.has(timer) || callbacks.has(timer)) {
          timer.wake();
        }
      }
    },

    countPendingSleeps: () => pending.size,

    countPendingCallbacks: () => callbacks.size,
  };
}
