export interface Clock {
  // Epoch milliseconds.
  readonly now: () => number;

  // Returns a cancel function. A negative delay counts as 0.
  readonly schedule: (fire: () => void, delayMs: number) => () => void;

  // Resolves early when the signal aborts, and never rejects.
  readonly sleep: (delayMs: number, signal?: AbortSignal) => Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),

  schedule: (fire, delayMs) => startTimer(fire, Math.max(0, delayMs)),

  sleep: (delayMs, signal) =>
    new Promise<void>((resolve) => {
      if (signal?.aborted === true) {
        resolve();

        return;
      }

      const finish = (): void => {
        cancelTimer();
        signal?.removeEventListener('abort', finish);
        resolve();
      };

      const cancelTimer = startTimer(finish, Math.max(0, delayMs));

      signal?.addEventListener('abort', finish, { once: true });
    }),
};

// setTimeout fires at once for a delay above this, so a longer delay runs in chunks.
const maxTimerMs = 2 ** 31 - 1;

function startTimer(fire: () => void, delayMs: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const arm = (remainingMs: number): void => {
    timer = setTimeout(
      () => {
        if (remainingMs > maxTimerMs) {
          arm(remainingMs - maxTimerMs);
        } else {
          fire();
        }
      },
      Math.min(remainingMs, maxTimerMs),
    );
  };

  arm(delayMs);

  return () => {
    clearTimeout(timer);
  };
}
