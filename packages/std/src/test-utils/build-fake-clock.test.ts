import { expect, test } from 'bun:test';
import { buildFakeClock } from './build-fake-clock.ts';
import { waitFor } from './wait-for.ts';

function setupTest() {
  const clock = buildFakeClock(1000);
  const woken: string[] = [];

  return {
    clock,
    woken,
    sleep: async (delayMs: number, signal?: AbortSignal) => {
      await clock.sleep(delayMs, signal);

      woken.push('slept');
    },
  };
}

test('it keeps a sleep asleep before time reaches its delay', () => {
  const ctx = setupTest();

  void ctx.sleep(50);
  ctx.clock.advance(49);

  expect(ctx.clock.countPendingSleeps()).toBe(1);
});

test('it wakes a sleep once time reaches its delay', async () => {
  const ctx = setupTest();

  void ctx.sleep(50);
  ctx.clock.advance(50);

  await waitFor(() => ctx.woken.length === 1);

  expect(ctx.clock.countPendingSleeps()).toBe(0);
});

test('it reports the time it was moved to', () => {
  const ctx = setupTest();

  ctx.clock.advance(250);

  expect(ctx.clock.now()).toBe(1250);
});

test('it cancels a sleep whose signal aborts', async () => {
  const ctx = setupTest();

  const controller = new AbortController();

  const slept = ctx.clock.sleep(1000, controller.signal);

  controller.abort();

  await expect(slept).toResolve();

  expect(ctx.clock.countPendingSleeps()).toBe(0);
});

test('it counts a sleep that has not elapsed', () => {
  const ctx = setupTest();

  void ctx.sleep(10);
  expect(ctx.clock.countPendingSleeps()).toBe(1);
});
