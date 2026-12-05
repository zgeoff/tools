import { expect, test } from 'bun:test';
import { buildFakeClock } from '../test-utils/build-fake-clock.ts';
import { waitUntil } from './wait-until.ts';

function setupTest() {
  const clock = buildFakeClock(1000);
  const reads: PromiseWithResolvers<number>[] = [];

  const listeners = new Set<() => void>();
  const controller = new AbortController();

  let listenersAtFirstRead: number | undefined;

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

  return {
    clock,
    reads,
    listeners,
    controller,
    readListenersAtFirstRead: () => listenersAtFirstRead,
    options: {
      read,
      isDone: (value: number) => value >= 10,
      onChange,
      clock,
    },
    change: () => {
      for (const wake of listeners) {
        wake();
      }
    },
    flush: () =>
      new Promise<void>((resolve) => {
        setImmediate(resolve);
      }),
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
  const result = waitUntil(ctx.options);

  ctx.reads[0]?.resolve(1);

  await ctx.flush();

  ctx.change();

  await ctx.flush();

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it reads again at the wake time with no change', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, wakeAtMs: () => 1500 });

  ctx.reads[0]?.resolve(1);

  await ctx.flush();
  await ctx.clock.advance(499);

  expect(ctx.reads).toHaveLength(1);

  await ctx.clock.advance(1);

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it reads again at once for a change that arrives while a read is in flight', async () => {
  const ctx = setupTest();
  const result = waitUntil(ctx.options);

  ctx.change();
  ctx.reads[0]?.resolve(1);

  await ctx.flush();

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
});

test('it gives up at the deadline when the value is not done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.reads[0]?.resolve(1);

  await ctx.flush();
  await ctx.clock.advance(1000);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
  expect(ctx.reads).toHaveLength(1);
});

test('it resolves done for a change during a stale read at the deadline', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();

  await ctx.clock.advance(1000);

  ctx.reads[1]?.resolve(10);

  const settled = await result;

  expect(settled).toStrictEqual({ done: true, value: 10 });
  expect(ctx.reads).toHaveLength(2);
});

test('it gives up at the deadline when the read after a change is not done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  ctx.change();

  await ctx.clock.advance(1000);

  ctx.reads[1]?.resolve(1);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
  expect(ctx.reads).toHaveLength(2);
});

test('it gives up at the deadline while a slow read has no change', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000 });

  await ctx.clock.advance(1000);

  const settled = await result;

  expect(settled).toStrictEqual({ done: false });
  expect(ctx.reads).toHaveLength(1);
});

test('it rejects with the reason of a signal that aborts during a wait', async () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  ctx.reads[0]?.resolve(1);

  await ctx.flush();

  ctx.controller.abort(reason);

  expect(result).rejects.toBe(reason);
});

test('it rejects with the reason of a signal that aborts during a read', () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  ctx.controller.abort(reason);

  expect(result).rejects.toBe(reason);
});

test('it rejects with the reason of a signal that is already aborted', () => {
  const ctx = setupTest();

  const reason = new Error('stopped');

  ctx.controller.abort(reason);

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  expect(result).rejects.toBe(reason);
});

test('it makes no read for a signal that is already aborted', () => {
  const ctx = setupTest();

  ctx.controller.abort(new Error('stopped'));

  const result = waitUntil({ ...ctx.options, signal: ctx.controller.signal });

  expect(ctx.reads).toHaveLength(0);
  expect(result).rejects.toThrow('stopped');
});

test('it rejects with the error of a read that throws', () => {
  const ctx = setupTest();

  const failure = new Error('read failed');

  const result = waitUntil({ ...ctx.options, read: () => Promise.reject(failure) });

  expect(result).rejects.toBe(failure);
});

test('it rejects with the error of a read that throws synchronously', () => {
  const ctx = setupTest();

  const failure = new Error('read failed');

  const result = waitUntil({
    ...ctx.options,
    read: () => {
      throw failure;
    },
  });

  expect(result).rejects.toBe(failure);
});

test('it leaves no listener or sleep after it resolves done', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000, wakeAtMs: () => 1500 });

  ctx.reads[0]?.resolve(1);

  await ctx.flush();

  ctx.change();

  await ctx.flush();

  ctx.reads[1]?.resolve(10);

  await result;

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after it gives up at the deadline', async () => {
  const ctx = setupTest();
  const result = waitUntil({ ...ctx.options, deadlineMs: 2000, wakeAtMs: () => 5000 });

  ctx.reads[0]?.resolve(1);

  await ctx.flush();
  await ctx.clock.advance(1000);

  await result;

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after an abort', async () => {
  const ctx = setupTest();

  const result = waitUntil({
    ...ctx.options,
    signal: ctx.controller.signal,
    deadlineMs: 2000,
    wakeAtMs: () => 1500,
  });

  ctx.reads[0]?.resolve(1);

  await ctx.flush();

  ctx.controller.abort(new Error('stopped'));

  await result.catch(() => {});

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it leaves no listener or sleep after a read throws', async () => {
  const ctx = setupTest();
  let calls = 0;

  const result = waitUntil({
    ...ctx.options,
    deadlineMs: 2000,
    wakeAtMs: () => 1500,
    read: () => {
      calls += 1;

      return calls === 1 ? Promise.resolve(1) : Promise.reject(new Error('read failed'));
    },
  });

  await ctx.flush();

  ctx.change();

  await result.catch(() => {});

  expect([ctx.listeners.size, ctx.clock.countPendingSleeps()]).toStrictEqual([0, 0]);
});

test('it removes its abort listener when it resolves done', async () => {
  const ctx = setupTest();
  const added: string[] = [];
  const removed: string[] = [];
  const signal = ctx.controller.signal;
  const add = signal.addEventListener.bind(signal);
  const remove = signal.removeEventListener.bind(signal);

  signal.addEventListener = (type: string, ...rest: [never, never?]) => {
    added.push(type);

    add(type, ...rest);
  };

  signal.removeEventListener = (type: string, ...rest: [never, never?]) => {
    removed.push(type);

    remove(type, ...rest);
  };

  const result = waitUntil({ ...ctx.options, signal });

  ctx.reads[0]?.resolve(10);

  await result;

  expect([added, removed]).toStrictEqual([['abort'], ['abort']]);
});
