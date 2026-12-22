import { systemClock } from '../clock/system-clock.ts';
import type { Clock } from '../clock/system-clock.ts';
import { isRecord } from '../guards/is-record.ts';
import { ignoreRejection } from '../promises/ignore-rejection.ts';

export interface BackgroundWorkOptions {
  // Times the limit of `stop`. The default is `systemClock`.
  readonly clock?: Pick<Clock, 'schedule'>;

  // Gets every failure, a synchronous throw included. It may be async.
  readonly onError: (error: unknown, label: string) => unknown;
}

export interface BackgroundWork {
  // Starts the work at once and returns nothing. The label says what the work does, for the log.
  readonly run: (label: string, work: (signal: AbortSignal) => unknown) => void;

  // Aborts the signal, then waits for the work in flight. Never rejects. Work must not stop the
  // owner that runs it, because it would wait for itself until the limit.
  readonly stop: (timeoutMs: number) => Promise<{ readonly unfinished: readonly string[] }>;
}

interface Piece {
  readonly label: string;
}

export function createBackgroundWork(options: BackgroundWorkOptions): BackgroundWork {
  const clock = options.clock ?? systemClock;

  const controller = new AbortController();
  const pieces = new Set<Piece>();

  const drained = Promise.withResolvers<void>();
  let stopped: ReturnType<BackgroundWork['stop']> | undefined;

  const runPiece = async (piece: Piece, work: (signal: AbortSignal) => unknown): Promise<void> => {
    try {
      const pending = toPendingPromise(work(controller.signal));

      // An await of a plain value would keep the piece for one more turn.
      if (pending !== undefined) {
        await pending;
      }
    } catch (error) {
      if (!isStopRejection(error, controller.signal)) {
        await sendFailure(options.onError, error, piece.label);
      }
    } finally {
      pieces.delete(piece);

      if (controller.signal.aborted && pieces.size === 0) {
        drained.resolve();
      }
    }
  };

  const waitForPieces = async (
    timeoutMs: number,
  ): Promise<{ readonly unfinished: readonly string[] }> => {
    if (pieces.size > 0) {
      try {
        const cancelLimit = clock.schedule(drained.resolve, timeoutMs);

        await drained.promise;

        cancelLimit();
      } catch (error) {
        // Without a working clock nothing limits the wait, so the stop ends here.
        ignoreRejection(
          sendFailure(options.onError, error, 'time the limit of a stop'),
          'sendFailure writes its own failure to the console',
        );
      }
    }

    return { unfinished: [...pieces].map((piece) => piece.label) };
  };

  return {
    run: (label, work) => {
      if (controller.signal.aborted) {
        const error = new Error(
          `"${label}" did not start, because its background work has stopped`,
        );

        ignoreRejection(
          sendFailure(options.onError, error, label),
          'sendFailure writes its own failure to the console',
        );

        return;
      }

      const piece = { label };

      pieces.add(piece);

      ignoreRejection(runPiece(piece, work), 'runPiece sends each failure of the work to onError');
    },

    stop: (timeoutMs) => {
      if (stopped === undefined) {
        // An abort listener or `onError` may call `stop` again, so the promise must exist first.
        const stopping = Promise.withResolvers<{ readonly unfinished: readonly string[] }>();

        stopped = stopping.promise;

        controller.abort();
        stopping.resolve(waitForPieces(timeoutMs));
      }

      return stopped;
    },
  };
}

// Reads `then` at most once, because a getter can answer differently the next time. An await never
// reads it on a native promise, so a getter that throws there can't lose the rejection.
function toPendingPromise(value: unknown): Promise<unknown> | undefined {
  if (value instanceof Promise) {
    return value;
  }

  const canHoldThen = (typeof value === 'object' && value !== null) || typeof value === 'function';
  const then = canHoldThen && 'then' in value ? value.then : undefined;

  if (typeof then !== 'function') {
    return undefined;
  }

  return new Promise((resolve, reject) => {
    Reflect.apply(then, value, [resolve, reject]);
  });
}

// Work that the abort ended rejects with the signal's reason, as `fetch` does, or with an error
// whose cause is that reason, as `node:timers/promises` does. Before the abort the reason is
// undefined, which would match an error that has no cause.
function isStopRejection(error: unknown, signal: AbortSignal): boolean {
  try {
    return (
      signal.aborted &&
      (error === signal.reason || (isRecord(error) && error['cause'] === signal.reason))
    );
  } catch {
    // An error whose `cause` can't be read is a failure like any other.
    return false;
  }
}

// Never rejects.
async function sendFailure(
  onError: BackgroundWorkOptions['onError'],
  error: unknown,
  label: string,
): Promise<void> {
  try {
    await onError(error, label);
  } catch (reportError) {
    // The label stays out of the first argument, where a `%` in it would format the errors.
    console.error(
      'background work "%s" failed, and so did its onError:',
      label,
      error,
      reportError,
    );
  }
}
