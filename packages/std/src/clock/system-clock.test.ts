import { expect, jest, onTestFinished, spyOn, test } from 'bun:test';
import { systemClock } from './system-clock.ts';

function setupTest() {
  const controller = new AbortController();

  return { controller };
}

test('it reads the current time in epoch milliseconds', () => {
  const before = Date.now();
  const now = systemClock.now();
  const after = Date.now();

  expect(now).toBeGreaterThanOrEqual(before);
  expect(now).toBeLessThanOrEqual(after);
});

test('it fires a scheduled callback after the delay', async () => {
  const fired = Promise.withResolvers<void>();
  let count = 0;

  systemClock.schedule(() => {
    count += 1;

    fired.resolve();
  }, 5);

  expect(count).toBe(0);

  await fired.promise;

  expect(count).toBe(1);
});

test('it treats a negative delay as 0 when it schedules', () => {
  const setTimeoutSpy = spyOn(globalThis, 'setTimeout');

  onTestFinished(() => {
    setTimeoutSpy.mockRestore();
  });

  const cancel = systemClock.schedule(() => {}, -1000);

  cancel();

  expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
});

test('it treats a negative delay as 0 when it sleeps', async () => {
  const setTimeoutSpy = spyOn(globalThis, 'setTimeout');

  onTestFinished(() => {
    setTimeoutSpy.mockRestore();
  });

  await systemClock.sleep(-5000);

  expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
});

test('it does not fire a cancelled callback, and a second cancel does nothing', async () => {
  let fired = 0;
  const control = Promise.withResolvers<void>();

  const cancel = systemClock.schedule(() => {
    fired += 1;
  }, 5);

  cancel();
  cancel();
  setTimeout(control.resolve, 30);

  await control.promise;

  expect(fired).toBe(0);
});

test('it ignores a cancel after the callback fired', async () => {
  const fired = Promise.withResolvers<void>();

  const cancel = systemClock.schedule(() => {
    fired.resolve();
  }, 1);

  await fired.promise;

  expect(() => {
    cancel();
  }).not.toThrow();
});

test('it resolves a sleep early when the signal aborts during it', async () => {
  const ctx = setupTest();
  const startedAt = performance.now();
  const nap = systemClock.sleep(60_000, ctx.controller.signal);

  ctx.controller.abort();

  await nap;

  expect(performance.now() - startedAt).toBeLessThan(5000);
});

test('it resolves at once for a signal that is already aborted', async () => {
  const ctx = setupTest();
  const startedAt = performance.now();

  ctx.controller.abort();

  await systemClock.sleep(60_000, ctx.controller.signal);

  expect(performance.now() - startedAt).toBeLessThan(5000);
});

test('it removes its abort listener when the sleep ends by time', async () => {
  const ctx = setupTest();
  const add = spyOn(ctx.controller.signal, 'addEventListener');
  const remove = spyOn(ctx.controller.signal, 'removeEventListener');

  onTestFinished(() => {
    add.mockRestore();
    remove.mockRestore();
  });

  await systemClock.sleep(1, ctx.controller.signal);

  expect(add.mock.calls.map((call) => call[0])).toStrictEqual(['abort']);
  expect(remove.mock.calls.map((call) => call[0])).toStrictEqual(['abort']);
  expect(remove.mock.calls[0]?.[1]).toBe(add.mock.calls[0]?.[1]);
});

test('it ends a sleep of 2 ** 31 ms after a sleep of 2 ** 31 - 1 ms that started with it', async () => {
  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  const endedSleeps: string[] = [];

  const longNap = (async () => {
    await systemClock.sleep(2 ** 31);

    endedSleeps.push('2 ** 31 ms');
  })();

  const shortNap = (async () => {
    await systemClock.sleep(2 ** 31 - 1);

    endedSleeps.push('2 ** 31 - 1 ms');
  })();

  jest.advanceTimersByTime(2 ** 31);

  await Promise.all([longNap, shortNap]);

  expect(endedSleeps).toStrictEqual(['2 ** 31 - 1 ms', '2 ** 31 ms']);
});

test('it fires a callback scheduled for 2 ** 31 ms exactly 2 ** 31 ms after it is scheduled', () => {
  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  const startedAtMs = Date.now();
  const firedAfterMs: number[] = [];

  systemClock.schedule(() => {
    firedAfterMs.push(Date.now() - startedAtMs);
  }, 2 ** 31);

  jest.advanceTimersByTime(2 ** 31 + 1000);

  expect(firedAfterMs).toStrictEqual([2 ** 31]);
});

test('it does not fire a callback scheduled for 2 ** 31 ms when cancelled 1 ms before it is due', () => {
  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  let fireCount = 0;

  const cancel = systemClock.schedule(() => {
    fireCount += 1;
  }, 2 ** 31);

  jest.advanceTimersByTime(2 ** 31 - 1);

  cancel();

  jest.advanceTimersByTime(1);

  expect(fireCount).toBe(0);
});

test('it resolves a sleep of 2 ** 31 ms when the signal aborts during it', async () => {
  const ctx = setupTest();

  const nap = (async () => {
    await systemClock.sleep(2 ** 31, ctx.controller.signal);

    return 'ended';
  })();

  ctx.controller.abort();

  const outcome = await nap;

  expect(outcome).toBe('ended');
});
