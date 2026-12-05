import { expect, test } from 'bun:test';
import { buildFakeClock } from './build-fake-clock.ts';

test('it wakes a sleep once time reaches its delay', async () => {
  const clock = buildFakeClock(1000);
  const woken: string[] = [];

  void (async () => {
    await clock.sleep(50);

    woken.push('slept');
  })();

  await clock.advance(49);

  expect(woken).toStrictEqual([]);

  await clock.advance(1);

  expect(woken).toStrictEqual(['slept']);
});

test('it reports the time it was moved to', async () => {
  const clock = buildFakeClock(1000);

  await clock.advance(250);

  expect(clock.now()).toBe(1250);
});

test('it cancels a sleep whose signal aborts', async () => {
  const clock = buildFakeClock(0);

  const controller = new AbortController();

  const slept = clock.sleep(1000, controller.signal);

  controller.abort();

  await expect(slept).toResolve();

  expect(clock.countPendingSleeps()).toBe(0);
});

test('it counts a sleep that has not elapsed', () => {
  const clock = buildFakeClock(0);

  void clock.sleep(10);
  expect(clock.countPendingSleeps()).toBe(1);
});
