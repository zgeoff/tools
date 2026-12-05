import type { Clock } from '../clock/system-clock.ts';

export interface WaitUntilOptions<T> {
  readonly read: () => Promise<T>;
  readonly isDone: (value: T) => boolean;

  // Subscribes `wake` to the changes that can make `isDone` true, and returns the unsubscribe.
  readonly onChange: (wake: () => void) => () => void;
  readonly clock: Pick<Clock, 'now' | 'sleep'>;
  readonly signal?: AbortSignal;

  // Absolute epoch milliseconds on the clock.
  readonly deadlineMs?: number;

  // Absolute epoch milliseconds on the clock at which to read again, such as a lease expiry.
  readonly wakeAtMs?: (value: T) => number | null;
}

export type WaitUntilResult<T> = { done: true; value: T } | { done: false };

// Rejects with the signal's reason on abort, and with the error of a read that throws.
export async function waitUntil<T>(options: WaitUntilOptions<T>): Promise<WaitUntilResult<T>> {
  options.signal?.throwIfAborted();
  const changes = createChangeLatch();
  const unsubscribe = options.onChange(changes.wake);
  const abort = createAbortLatch(options.signal);

  try {
    for (;;) {
      const result = await runCycle(options, changes, abort.promise);

      if (result !== undefined) {
        return result;
      }
    }
  } finally {
    unsubscribe();

    abort.dispose();
  }
}

interface ChangeLatch {
  readonly wake: () => void;
  readonly reset: () => void;
  readonly hasChanged: () => boolean;
  readonly waitForChange: () => Promise<'change'>;
  readonly stopWaiting: () => void;
}

function createChangeLatch(): ChangeLatch {
  let changed = false;
  let notify: (() => void) | undefined;

  return {
    wake: () => {
      changed = true;
      notify?.();
    },
    reset: () => {
      changed = false;
    },
    hasChanged: () => changed,
    waitForChange: () =>
      new Promise<'change'>((resolve) => {
        notify = () => {
          resolve('change');
        };
      }),
    stopWaiting: () => {
      notify = undefined;
    },
  };
}

interface AbortLatch {
  readonly promise: Promise<never>;
  readonly dispose: () => void;
}

function createAbortLatch(signal: AbortSignal | undefined): AbortLatch {
  const state: { listener?: () => void } = {};

  const aborted = new Promise<void>((resolve) => {
    if (signal === undefined) {
      return;
    }

    state.listener = () => {
      resolve();
    };

    signal.addEventListener('abort', state.listener, { once: true });
  });

  const promise = rejectWithReason(aborted, signal);

  void ignoreRejection(promise);

  return {
    promise,
    dispose: () => {
      if (signal !== undefined && state.listener !== undefined) {
        signal.removeEventListener('abort', state.listener);
      }
    },
  };
}

async function rejectWithReason(
  aborted: Promise<void>,
  signal: AbortSignal | undefined,
): Promise<never> {
  await aborted;

  signal?.throwIfAborted();
  throw new Error('the signal did not abort');
}

async function ignoreRejection(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    // The wait that races the promise reports the rejection.
  }
}

// One read and one wait. Returns undefined when the wait should read again.
async function runCycle<T>(
  options: WaitUntilOptions<T>,
  changes: ChangeLatch,
  aborted: Promise<never>,
): Promise<WaitUntilResult<T> | undefined> {
  const cycle = new AbortController();

  try {
    changes.reset();

    const deadline = sleepThen(options.clock, options.deadlineMs, cycle.signal, 'deadline');

    const outcome = await Promise.race([readValue(options.read), deadline, aborted]);

    if (outcome === 'deadline') {
      return await finishAtDeadline(options, aborted, changes.hasChanged());
    }

    if (options.isDone(outcome.value)) {
      return { done: true, value: outcome.value };
    }

    if (changes.hasChanged()) {
      return undefined;
    }

    if (options.deadlineMs !== undefined && options.clock.now() >= options.deadlineMs) {
      return { done: false };
    }

    const dueAtMs = options.wakeAtMs?.(outcome.value) ?? null;
    const wake = sleepThen(options.clock, dueAtMs ?? undefined, cycle.signal, 'wake');

    const event = await Promise.race([changes.waitForChange(), wake, deadline, aborted]);

    changes.stopWaiting();

    if (event !== 'deadline') {
      return undefined;
    }

    const isWakeDue = dueAtMs !== null && dueAtMs <= options.clock.now();

    return await finishAtDeadline(options, aborted, changes.hasChanged() || isWakeDue);
  } finally {
    changes.stopWaiting();
    cycle.abort();
  }
}

// Resolves with the tag once the clock reaches atMs, and never resolves for an undefined time.
async function sleepThen<Tag extends string>(
  clock: Pick<Clock, 'now' | 'sleep'>,
  atMs: number | undefined,
  cancel: AbortSignal,
  tag: Tag,
): Promise<Tag> {
  if (atMs === undefined) {
    return new Promise<never>(() => {});
  }

  await clock.sleep(Math.max(0, atMs - clock.now()), cancel);

  return tag;
}

async function readValue<T>(read: () => Promise<T>): Promise<{ value: T }> {
  const value = await read();

  return { value };
}

async function finishAtDeadline<T>(
  options: WaitUntilOptions<T>,
  aborted: Promise<never>,
  shouldReadAgain: boolean,
): Promise<WaitUntilResult<T>> {
  if (!shouldReadAgain) {
    return { done: false };
  }

  const last = await Promise.race([readValue(options.read), aborted]);

  return options.isDone(last.value) ? { done: true, value: last.value } : { done: false };
}
