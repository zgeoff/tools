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

  await expect(fired.promise).toResolve();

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

test('it ends a sleep longer than a timer can count only once the full delay passes', () => {
  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  const nap = systemClock.sleep(2 ** 31);
  const statuses: string[] = [];

  jest.advanceTimersByTime(2 ** 31 - 1);
  statuses.push(Bun.peek.status(nap));
  jest.advanceTimersByTime(1);
  statuses.push(Bun.peek.status(nap));

  expect(statuses).toStrictEqual(['pending', 'fulfilled']);
});

test('it fires a callback scheduled longer than a timer can count only once the full delay passes', () => {
  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  const counts: number[] = [];
  let fired = 0;

  systemClock.schedule(() => {
    fired += 1;
  }, 2 ** 31);

  jest.advanceTimersByTime(2 ** 31 - 1);
  counts.push(fired);
  jest.advanceTimersByTime(1);
  counts.push(fired);

  expect(counts).toStrictEqual([0, 1]);
});

test('it does not fire a callback scheduled longer than a timer can count when cancelled after the first timer', () => {
  jest.useFakeTimers();

  onTestFinished(() => {
    jest.useRealTimers();
  });

  let fired = 0;

  const cancel = systemClock.schedule(() => {
    fired += 1;
  }, 2 ** 31);

  jest.advanceTimersByTime(2 ** 31 - 1);

  cancel();

  jest.advanceTimersByTime(1);

  expect(fired).toBe(0);
});
