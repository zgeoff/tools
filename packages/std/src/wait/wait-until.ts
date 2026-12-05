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

  // Absolute epoch milliseconds on the clock at which to read again, such as a lease expiry. A
  // time that is not after the clock's now counts as no wake time.
  readonly wakeAtMs?: (value: T) => number | null;
}

export type WaitUntilResult<T> = { done: true; value: T } | { done: false };

interface ChangeState {
  version: number;
  readonly notifiers: Set<() => void>;
}

// Rejects with the signal's reason on abort, and with the error of a read that throws.
export async function waitUntil<T>(options: WaitUntilOptions<T>): Promise<WaitUntilResult<T>> {
  options.signal?.throwIfAborted();
  const changes: ChangeState = { version: 0, notifiers: new Set() };

  const unsubscribe = options.onChange(() => {
    changes.version += 1;

    for (const notify of changes.notifiers) {
      notify();
    }
  });

  let result: WaitUntilResult<T>;

  try {
    options.signal?.throwIfAborted();

    result = await runRounds(options, changes);
  } catch (error) {
    // The wait already fails, so an error from the cleanup would hide the cause.
    runCleanup([unsubscribe]);
    throw error;
  }

  const cleanupError = runCleanup([unsubscribe]);

  if (cleanupError !== undefined) {
    throw cleanupError.error;
  }

  return result;
}

async function runRounds<T>(
  options: WaitUntilOptions<T>,
  changes: ChangeState,
): Promise<WaitUntilResult<T>> {
  let isRestart = false;

  for (;;) {
    const result = await runRound(options, changes, isRestart);

    if (result !== undefined) {
      return result;
    }

    isRestart = true;
  }
}

// One read and one wait. Returns undefined when the wait should read again.
async function runRound<T>(
  options: WaitUntilOptions<T>,
  changes: ChangeState,
  isRestart: boolean,
): Promise<WaitUntilResult<T> | undefined> {
  // A read that follows a change gets its answer even after the deadline.
  if (isRestart && isDeadlinePast(options)) {
    return await readUntilStable(options, changes);
  }

  const round = new AbortController();

  const since = changes.version;

  try {
    const deadline = watchDeadline(options, round.signal);
    const aborted = watchAbort(options.signal, round.signal);

    const outcome = await Promise.race([readValue(options.read), deadline, aborted]);

    options.signal?.throwIfAborted();

    if (outcome === 'deadline') {
      return changes.version === since ? { done: false } : await readUntilStable(options, changes);
    }

    if (changes.version !== since) {
      return undefined;
    }

    const isDone = options.isDone(outcome.value);

    options.signal?.throwIfAborted();

    if (isDone) {
      return { done: true, value: outcome.value };
    }

    if (isDeadlinePast(options)) {
      return { done: false };
    }

    const dueAtMs = pickWakeTime(options, outcome.value);

    const event = await Promise.race([
      watchChange(changes, since, round.signal),
      watchWake(options.clock, dueAtMs, round.signal),
      deadline,
      aborted,
    ]);

    options.signal?.throwIfAborted();

    if (event !== 'deadline') {
      return undefined;
    }

    const isWakeDue = dueAtMs !== null && dueAtMs <= options.clock.now();

    return changes.version === since && !isWakeDue
      ? { done: false }
      : await readUntilStable(options, changes);
  } finally {
    round.abort();
  }
}

function isDeadlinePast<T>(options: WaitUntilOptions<T>): boolean {
  return options.deadlineMs !== undefined && options.clock.now() >= options.deadlineMs;
}

// Reads until a read finishes with no change during it, then answers from that read. It races
// only an abort, so it holds a slow read past the deadline.
async function readUntilStable<T>(
  options: WaitUntilOptions<T>,
  changes: ChangeState,
): Promise<WaitUntilResult<T>> {
  for (;;) {
    const result = await readStable(options, changes);

    if (result !== undefined) {
      return result;
    }
  }
}

async function readStable<T>(
  options: WaitUntilOptions<T>,
  changes: ChangeState,
): Promise<WaitUntilResult<T> | undefined> {
  const round = new AbortController();

  const since = changes.version;

  try {
    const outcome = await Promise.race([
      readValue(options.read),
      watchAbort(options.signal, round.signal),
    ]);

    options.signal?.throwIfAborted();

    if (changes.version !== since) {
      return undefined;
    }

    const isDone = options.isDone(outcome.value);

    options.signal?.throwIfAborted();

    return isDone ? { done: true, value: outcome.value } : { done: false };
  } finally {
    round.abort();
  }
}

async function readValue<T>(read: () => Promise<T>): Promise<{ value: T }> {
  const value = await read();

  return { value };
}

// Settles when the signal aborts, with the signal's reason as the rejection. The round's end
// removes the listener, so a long wait keeps none from the rounds before.
async function watchAbort(signal: AbortSignal | undefined, round: AbortSignal): Promise<never> {
  if (signal === undefined) {
    return neverSettle();
  }

  await new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();

      return;
    }

    const onAbort = (): void => {
      resolve();
    };

    signal.addEventListener('abort', onAbort, { once: true });

    round.addEventListener(
      'abort',
      () => {
        signal.removeEventListener('abort', onAbort);
      },
      { once: true },
    );
  });

  signal.throwIfAborted();
  throw new Error('the signal did not abort');
}

function neverSettle(): Promise<never> {
  return new Promise<never>(() => {});
}

function watchDeadline<T>(options: WaitUntilOptions<T>, round: AbortSignal): Promise<'deadline'> {
  if (options.deadlineMs === undefined) {
    return neverSettle();
  }

  if (isDeadlinePast(options)) {
    return Promise.resolve('deadline');
  }

  return sleepUntil(options.clock, options.deadlineMs, round, 'deadline');
}

async function sleepUntil<Tag extends string>(
  clock: Pick<Clock, 'now' | 'sleep'>,
  atMs: number,
  round: AbortSignal,
  tag: Tag,
): Promise<Tag> {
  await clock.sleep(Math.max(0, atMs - clock.now()), round);

  return tag;
}

// The wake time to sleep to, or null when `wakeAtMs` gives none or one that is not in the future.
function pickWakeTime<T>(options: WaitUntilOptions<T>, value: T): number | null {
  const dueAtMs = options.wakeAtMs?.(value) ?? null;

  options.signal?.throwIfAborted();

  return dueAtMs !== null && dueAtMs > options.clock.now() ? dueAtMs : null;
}

// Resolves when a change moves the version off `since`, also one that came before this call.
function watchChange(changes: ChangeState, since: number, round: AbortSignal): Promise<'change'> {
  return new Promise<'change'>((resolve) => {
    if (changes.version !== since) {
      resolve('change');

      return;
    }

    const notify = (): void => {
      resolve('change');
    };

    changes.notifiers.add(notify);

    round.addEventListener(
      'abort',
      () => {
        changes.notifiers.delete(notify);
      },
      { once: true },
    );
  });
}

function watchWake(
  clock: Pick<Clock, 'now' | 'sleep'>,
  dueAtMs: number | null,
  round: AbortSignal,
): Promise<'wake'> {
  return dueAtMs === null ? neverSettle() : sleepUntil(clock, dueAtMs, round, 'wake');
}

// Runs every step, and returns the error of the first step that threw.
function runCleanup(steps: readonly (() => void)[]): { error: unknown } | undefined {
  let first: { error: unknown } | undefined;

  for (const step of steps) {
    try {
      step();
    } catch (error) {
      first ??= { error };
    }
  }

  return first;
}
