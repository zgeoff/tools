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

test('it keeps a sleep asleep before time reaches its delay', async () => {
  const ctx = setupTest();
  const sleeping = ctx.sleep(50);

  ctx.clock.advance(49);

  expect(ctx.clock.countPendingSleeps()).toBe(1);

  ctx.clock.advance(1);

  await sleeping;
});

test('it wakes a sleep once time reaches its delay', async () => {
  const ctx = setupTest();
  const sleeping = ctx.sleep(50);

  ctx.clock.advance(50);

  await sleeping;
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

test('it counts a sleep that has not elapsed', async () => {
  const ctx = setupTest();
  const sleeping = ctx.sleep(10);

  expect(ctx.clock.countPendingSleeps()).toBe(1);

  ctx.clock.advance(10);

  await sleeping;
});

test('it fires a scheduled callback once time reaches its delay', () => {
  const ctx = setupTest();
  const fired: string[] = [];

  ctx.clock.schedule(() => {
    fired.push('late');
  }, 50);

  ctx.clock.schedule(() => {
    fired.push('early');
  }, 20);

  ctx.clock.advance(49);

  const firedBefore = [...fired];

  ctx.clock.advance(1);

  expect(firedBefore).toStrictEqual(['early']);
  expect(fired).toStrictEqual(['early', 'late']);
  expect(ctx.clock.countPendingCallbacks()).toBe(0);
});

test('it never fires a cancelled callback, even one cancelled as time moves', () => {
  const ctx = setupTest();
  const fired: string[] = [];

  const cancelLate = ctx.clock.schedule(() => {
    fired.push('late');
  }, 50);

  ctx.clock.schedule(() => {
    cancelLate();
  }, 20);

  ctx.clock.advance(50);

  expect(fired).toStrictEqual([]);
});
