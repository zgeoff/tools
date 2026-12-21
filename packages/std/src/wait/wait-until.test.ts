import { expect, test } from 'bun:test';
import { heapStats } from 'bun:jsc';
import { buildFakeClock } from '../test-utils/build-fake-clock.ts';
import { waitFor } from '../test-utils/wait-for.ts';
import { waitUntil } from './wait-until.ts';

function setupTest() {
  const clock = buildFakeClock(1000);
  const reads: PromiseWithResolvers<number>[] = [];

  const listeners = new Set<() => void>();
  const controller = new AbortController();
  const abortListeners = new Set<unknown>();

  const spent = Promise.withResolvers<number>();
  let listenersAtFirstRead: number | undefined;
  const add = controller.signal.addEventListener.bind(controller.signal);
  const remove = controller.signal.removeEventListener.bind(controller.signal);

  controller.signal.addEventListener = (type: string, ...rest: [never, never?]) => {
    abortListeners.add(rest[0]);

    add(type, ...rest);
  };

  controller.signal.removeEventListener = (type: string, ...rest: [never, never?]) => {
    abortListeners.delete(rest[0]);

    remove(type, ...rest);
  };

  const read = () => {
    listenersAtFirstRead ??= listeners.size;

    const pending = Promise.withResolvers<number>();

    reads.push(pending);

    return pending.promise;
  };

  const onChange = (wake: () => void) => {
    listeners.add(wake);

    return () => {
      listeners.delete(wake);
    };
  };

  const change = () => {
    for (const wake of listeners) {
      wake();
    }
  };

  return {
    clock,
    reads,
    listeners,
    controller,
    change,
    countAbortListeners: () => abortListeners.size,
    readListenersAtFirstRead: () => listenersAtFirstRead,
    options: {
      read,
      isDone: (value: number) => value >= 10,
      onChange,
      clock,
    },

    // Options whose first read, once answered, leaves the wait asleep on a wake time and a deadline.
    sleepingOptions: { deadlineMs: 10_000, wakeAtMs: () => 9000 },
    waitUntilAsleep: () => waitFor(() => clock.countPendingSleeps() === 2),
    waitForRead: (count: number) => waitFor(() => reads.length === count),

    // Answers read number `from` and fires a change, until read number `to` has started.
    changeRounds: async (from: number, to: number) => {
      for (let round = from; round < to; round += 1) {
        reads[round]?.resolve(1);

        // Keeps no promise per round in the test itself.
        reads[round] = spent;

        await waitFor(() => clock.countPendingSleeps() === 2);

        change();

        await waitFor(() => reads.length === round + 2);
      }
    },
  };
}

test('it resolves done on the first read when the value is done', async () => {
  const ctx = setupTest();
  const result = waitUntil(ctx.options);

  ctx.reads[0]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it subscribes before the first read', async () => {
  const ctx = setupTest();
  const result = waitUntil(ctx.options);

  ctx.reads[0]?.resolve(10);

  await result;

  expect(ctx.readListenersAtFirstRead()).toBe(1);
});

test('it reads again on a change and resolves done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, ...ctx.sleepingOptions });

  ctx.reads[0]?.resolve(1);

  await ctx.waitUntilAsleep();

  ctx.change();

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it reads again at the wake time with no change', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, wakeAtMs: () => 1500 });

  ctx.reads[0]?.resolve(1);

  await waitFor(() => ctx.clock.countPendingSleeps() === 1);

  ctx.clock.advance(499);

  expect(ctx.reads).toHaveLength(1);

  ctx.clock.advance(1);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it never reads again at a wake time that is not in the future', async () => {
  const ctx = setupTest();
  let wakeCalls = 0;

  const result = waitUntil({
    ...ctx.options,
    deadlineMs: 10_000,
    wakeAtMs: () => {
      wakeCalls += 1;

      return 1000;
    },
  });

  ctx.reads[0]?.resolve(1);

  await waitFor(() => wakeCalls === 1);

  expect(ctx.clock.countPendingSleeps()).toBe(1);

  ctx.clock.advance(10_000);

  await result;
});

test('it reads again at once for a change that arrives while a read is in flight', async () => {
  const ctx = setupTest();
  const result = waitUntil(ctx.options);

  ctx.change();
  ctx.reads[0]?.resolve(1);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it discards a done value that a change made stale', async () => {
  const ctx = setupTest();
  const result = waitUntil(ctx.options);

  ctx.change();
  ctx.reads[0]?.resolve(10);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(11);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 11 });
});

test('it reads again for a change that fires inside wakeAtMs', async () => {
  const ctx = setupTest();

  const result = waitUntil({
    ...ctx.options,
    wakeAtMs: () => {
      ctx.change();

      return 5000;
    },
  });

  ctx.reads[0]?.resolve(1);

  await ctx.waitForRead(2);

  expect(ctx.reads).toHaveLength(2);
  ctx.reads[1]?.resolve(10);

  await result;
});

test('it gives up at the deadline when the value is not done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.reads[0]?.resolve(1);

  await waitFor(() => ctx.clock.countPendingSleeps() === 1);

  ctx.clock.advance(1000);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
});

test('it makes no read at the deadline when the value is not done and nothing changed', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.reads[0]?.resolve(1);

  await waitFor(() => ctx.clock.countPendingSleeps() === 1);

  ctx.clock.advance(1000);

  await result;

  expect(ctx.reads).toHaveLength(1);
});

test('it resolves done for a change during a stale read at the deadline', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();
  ctx.clock.advance(1000);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it gives up when the one read after a change at the deadline is not done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();
  ctx.clock.advance(1000);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(1);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
});

test('it makes exactly one more read for a change during a stale read at the deadline', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();
  ctx.clock.advance(1000);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(1);

  await result;

  expect(ctx.reads).toHaveLength(2);
});

test('it decides from the last read at the deadline when a change lands during it', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();
  ctx.clock.advance(1000);

  await ctx.waitForRead(2);

  ctx.change();
  ctx.reads[1]?.resolve(1);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
});

test('it makes no read beyond the last one when changes keep landing at the deadline', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();
  ctx.clock.advance(1000);

  await ctx.waitForRead(2);

  ctx.change();
  ctx.reads[1]?.resolve(1);

  await result;

  expect(ctx.reads).toHaveLength(2);
});

test('it resolves done for a read that settles at once when the deadline has passed', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 1000 });

  ctx.reads[0]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it gives up at the deadline while a slow read has no change', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.clock.advance(1000);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
});

test('it gives up at once for a deadline that has passed while a read is blocked', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 1000 });

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
});

test('it rejects with the reason of a signal that aborts during a wait', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  ctx.reads[0]?.resolve(1);
  ctx.controller.abort(reason);

  await expect(result).rejects.toBe(reason);
});

test('it rejects with the reason of a signal that aborts during a read', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  ctx.controller.abort(reason);

  await expect(result).rejects.toBe(reason);
});

test('it rejects with the reason of a signal that is already aborted', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  ctx.controller.abort(reason);

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  await expect(result).rejects.toBe(reason);
});

test('it makes no read for a signal that is already aborted', async () => {
  const ctx = setupTest();

  ctx.controller.abort(new Error('stopped'));

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  expect(ctx.reads).toHaveLength(0);

  await expect(result).rejects.toThrow('stopped');
});

test('it rejects with the reason of a signal that aborts inside onChange', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({
    ...ctx.options,
    signal: ctx.controller.signal,
    onChange: () => {
      ctx.controller.abort(reason);

      return () => {};
    },
  });

  await expect(result).rejects.toBe(reason);
});

test('it rejects with the reason of a signal that aborts inside isDone', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({
    ...ctx.options,
    signal: ctx.controller.signal,
    isDone: () => {
      ctx.controller.abort(reason);

      return true;
    },
  });

  ctx.reads[0]?.resolve(10);

  await expect(result).rejects.toBe(reason);
});

test('it rejects with the reason of a signal that aborts inside wakeAtMs', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({
    ...ctx.options,
    signal: ctx.controller.signal,
    wakeAtMs: () => {
      ctx.controller.abort(reason);

      return 5000;
    },
  });

  ctx.reads[0]?.resolve(1);

  await expect(result).rejects.toBe(reason);
});

test('it rejects with the error of a read that throws', async () => {
  const ctx = setupTest();

  const failure = new Error('read failed');

  const result = waitUntil({ ...ctx.options, read: () => Promise.reject(failure) });

  await expect(result).rejects.toBe(failure);
});

test('it rejects with the error of a read that throws synchronously', async () => {
  const ctx = setupTest();

  const failure = new Error('read failed');

  const result = waitUntil({
    ...ctx.options,
    read: () => {
      throw failure;
    },
  });

  await expect(result).rejects.toBe(failure);
});

test('it rejects with the read error when the unsubscribe throws too', async () => {
  const ctx = setupTest();

  const failure = new Error('read failed');

  const result = waitUntil({
    ...ctx.options,
    read: () => Promise.reject(failure),
    onChange: () => () => {
      throw new Error('unsubscribe failed');
    },
  });

  await expect(result).rejects.toBe(failure);
});

test('it rejects with the unsubscribe error when only the cleanup throws', async () => {
  const ctx = setupTest();

  const failure = new Error('unsubscribe failed');

  const result = waitUntil({
    ...ctx.options,
    onChange: () => () => {
      throw failure;
    },
  });

  ctx.reads[0]?.resolve(10);

  await expect(result).rejects.toBe(failure);
});

test('it removes its abort listener and sleeps when the unsubscribe throws', async () => {
  const ctx = setupTest();

  const result = waitUntil({
    ...ctx.options,
    ...ctx.sleepingOptions,
    signal: ctx.controller.signal,
    onChange: () => () => {
      throw new Error('unsubscribe failed');
    },
  });

  ctx.reads[0]?.resolve(1);

  await ctx.waitUntilAsleep();

  ctx.clock.advance(9000);

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(10);

  await result.catch(() => {});

  expect([ctx.countAbortListeners(), ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after it resolves done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, ...ctx.sleepingOptions });

  ctx.reads[0]?.resolve(1);

  await ctx.waitUntilAsleep();

  ctx.change();

  await ctx.waitForRead(2);

  ctx.reads[1]?.resolve(10);

  await result;

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after it gives up at the deadline', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000, wakeAtMs: () => 5000 });

  ctx.reads[0]?.resolve(1);

  await ctx.waitUntilAsleep();

  ctx.clock.advance(1000);

  await result;

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after an abort', async () => {
  const ctx = setupTest();

  const result = waitUntil({
    ...ctx.options,
    ...ctx.sleepingOptions,
    signal: ctx.controller.signal,
  });

  ctx.reads[0]?.resolve(1);

  await ctx.waitUntilAsleep();

  ctx.controller.abort(new Error('stopped'));

  await result.catch(() => {});

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after a read throws', async () => {
  const ctx = setupTest();
  let calls = 0;

  const result = waitUntil({
    ...ctx.options,
    ...ctx.sleepingOptions,
    read: () => {
      calls += 1;

      return calls === 1 ? Promise.resolve(1) : Promise.reject(new Error('read failed'));
    },
  });

  await ctx.waitUntilAsleep();

  ctx.change();

  await result.catch(() => {});

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it removes its abort listener when it resolves done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  ctx.reads[0]?.resolve(10);

  await result;

  expect(ctx.countAbortListeners()).toBe(0);
});

test('it keeps one abort listener and no extra sleeps over many changes', async () => {
  const ctx = setupTest();

  const result = waitUntil({
    ...ctx.options,
    ...ctx.sleepingOptions,
    signal: ctx.controller.signal,
  });

  await ctx.changeRounds(0, 200);

  expect([ctx.countAbortListeners(), ctx.clock.countPendingSleeps()]).toStrictEqual([1, 1]);

  const reason = new Error('stopped');

  ctx.controller.abort(reason);

  await expect(result).rejects.toBe(reason);
});

test('it holds no promise per round over many changes', async () => {
  const ctx = setupTest();

  const result = waitUntil({
    ...ctx.options,
    ...ctx.sleepingOptions,
    signal: ctx.controller.signal,
  });

  await ctx.changeRounds(0, 50);

  Bun.gc(true);

  const early = heapStats().objectTypeCounts['Promise'] ?? 0;

  await ctx.changeRounds(50, 400);

  Bun.gc(true);

  const late = heapStats().objectTypeCounts['Promise'] ?? 0;

  expect(late - early).toBeLessThan(100);

  const reason = new Error('stopped');

  ctx.controller.abort(reason);

  await expect(result).rejects.toBe(reason);
});
