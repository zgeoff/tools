import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { buildFakeClock } from '../test-utils/build-fake-clock.ts';
import { runBunScript } from '../test-utils/run-bun-script.ts';
import { waitFor } from '../test-utils/wait-for.ts';
import { waitUntilAborted } from '../test-utils/wait-until-aborted.ts';
import { createBackgroundWork } from './create-background-work.ts';

function setupTest() {
  const clock = buildFakeClock(1000);
  const onError = mock<(error: unknown, label: string) => unknown>();
  const consoleError = spyOn(console, 'error').mockImplementation(() => {});

  onTestFinished(() => {
    consoleError.mockRestore();
  });

  return {
    clock,
    onError,
    consoleError,
    background: createBackgroundWork({ clock, onError }),
    modulePath: JSON.stringify(`${import.meta.dir}/create-background-work.ts`),
  };
}

test('it calls each piece of work before run returns', () => {
  const ctx = setupTest();
  const events: string[] = [];

  ctx.background.run('fill the kettle', async () => {
    events.push('fill');

    await Promise.resolve();
  });

  events.push('first run returned');
  ctx.background.run('warm the pot', () => events.push('warm'));

  expect(events).toStrictEqual(['fill', 'first run returned', 'warm']);
});

test('it sends a synchronous throw to onError and does not throw', () => {
  const ctx = setupTest();

  const error = new Error('no water');

  ctx.background.run('fill the kettle', () => {
    throw error;
  });

  expect(ctx.onError.mock.calls).toStrictEqual([[error, 'fill the kettle']]);
});

test('it sends a rejection that has no cause to onError before any stop', async () => {
  const ctx = setupTest();

  const error = new Error('no water');

  ctx.background.run('fill the kettle', () => Promise.reject(error));

  await waitFor(() => ctx.onError.mock.calls.length > 0);

  expect(ctx.onError.mock.calls).toStrictEqual([[error, 'fill the kettle']]);
});

test('it writes both errors to the console when onError throws', async () => {
  const ctx = setupTest();

  const error = new Error('no water');
  const reportError = new Error('log closed');

  ctx.onError.mockImplementation(() => {
    throw reportError;
  });

  ctx.background.run('fill the kettle', () => Promise.reject(error));

  await waitFor(() => ctx.consoleError.mock.calls.length > 0);

  expect(ctx.consoleError.mock.calls).toStrictEqual([
    [expect.toInclude('its onError'), 'fill the kettle', error, reportError],
  ]);
});

test('it writes both errors to the console when onError rejects', async () => {
  const ctx = setupTest();

  const error = new Error('no water');
  const reportError = new Error('log closed');

  ctx.onError.mockImplementation(() => Promise.reject(reportError));
  ctx.background.run('fill the kettle', () => Promise.reject(error));

  await waitFor(() => ctx.consoleError.mock.calls.length > 0);

  expect(ctx.consoleError.mock.calls).toStrictEqual([
    [expect.toInclude('its onError'), 'fill the kettle', error, reportError],
  ]);
});

test('it finishes work that returns no promise at once', async () => {
  const ctx = setupTest();

  ctx.background.run('warm the pot', () => 'warm');

  const stopping = ctx.background.stop(5000);

  // a limit is only set for work in flight
  expect(ctx.clock.countPendingCallbacks()).toBe(0);

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: [] });
});

test('it forgets work that ended before the stop', async () => {
  const ctx = setupTest();

  ctx.background.run('fill the kettle', () => Promise.reject(new Error('no water')));

  await waitFor(() => ctx.onError.mock.calls.length > 0);

  const stopping = ctx.background.stop(5000);

  expect(ctx.clock.countPendingCallbacks()).toBe(0);

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: [] });
});

test('it aborts the signal of the work in flight on a stop', async () => {
  const ctx = setupTest();
  const signals: AbortSignal[] = [];

  ctx.background.run('warm the pot', (signal) => signals.push(signal));

  const wasAborted = signals[0]?.aborted;

  await ctx.background.stop(5000);

  expect([wasAborted, signals[0]?.aborted]).toStrictEqual([false, true]);
});

test('it resolves a stop as soon as the last work ends, and cancels the limit', async () => {
  const ctx = setupTest();
  const filled = Promise.withResolvers<void>();
  const warmed = Promise.withResolvers<void>();

  const error = new Error('no water');

  ctx.background.run('fill the kettle', () => filled.promise);
  ctx.background.run('warm the pot', () => warmed.promise);

  const stopping = ctx.background.stop(5000);
  const limitsBefore = ctx.clock.countPendingCallbacks();

  filled.reject(error);

  // the first work ends well before the last, so a stop that ends early lists the last
  await waitFor(() => ctx.onError.mock.calls.length > 0);

  warmed.resolve();

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: [] });
  expect([limitsBefore, ctx.clock.countPendingCallbacks()]).toStrictEqual([1, 0]);
});

test('it waits for the work in flight after other work ended before the stop', async () => {
  const ctx = setupTest();
  const filled = Promise.withResolvers<void>();

  ctx.background.run('warm the pot', () => 'warm');
  ctx.background.run('fill the kettle', () => filled.promise);

  const stopping = ctx.background.stop(5000);

  filled.resolve();

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: [] });
});

test('it lists work that awaits the stop of its own owner', async () => {
  const ctx = setupTest();

  ctx.background.run('close the shop', () => ctx.background.stop(5000));

  const stopping = ctx.background.stop(5000);

  ctx.clock.advance(5000);

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: ['close the shop'] });
});

test('it lists the work that has not ended when a stop reaches its limit', async () => {
  const ctx = setupTest();
  const filled = Promise.withResolvers<void>();
  const never = Promise.withResolvers<void>();

  ctx.background.run('fill the kettle', () => filled.promise);
  ctx.background.run('warm the pot', () => never.promise);
  ctx.background.run('steep the leaves', () => never.promise);

  const stopping = ctx.background.stop(5000);

  filled.resolve();
  ctx.clock.advance(4999);

  const limitsBefore = ctx.clock.countPendingCallbacks();

  ctx.clock.advance(1);

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: ['warm the pot', 'steep the leaves'] });
  expect(limitsBefore).toBe(1);
});

test('it times the limit of a stop by the system clock by default', async () => {
  const background = createBackgroundWork({ onError: () => {} });

  background.run('warm the pot', () => Promise.withResolvers<void>().promise);

  const result = await background.stop(1);

  expect(result).toStrictEqual({ unfinished: ['warm the pot'] });
});

test('it counts work as unfinished until its onError has settled', async () => {
  const ctx = setupTest();

  ctx.onError.mockReturnValue(Promise.withResolvers<void>().promise);
  ctx.background.run('fill the kettle', () => Promise.reject(new Error('no water')));

  await waitFor(() => ctx.onError.mock.calls.length > 0);

  const stopping = ctx.background.stop(5000);

  ctx.clock.advance(5000);

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: ['fill the kettle'] });
});

test('it returns the promise of the first stop from a second one', async () => {
  const ctx = setupTest();
  const first = ctx.background.stop(5000);
  const second = ctx.background.stop(1);

  expect(second).toBe(first);

  await first;
});

test('it returns the promise of the first stop to an abort listener that stops again', async () => {
  const ctx = setupTest();
  const stops: unknown[] = [];

  ctx.background.run('warm the pot', (signal) => {
    signal.addEventListener('abort', () => {
      stops.push(ctx.background.stop(1));
    });
  });

  const first = ctx.background.stop(5000);

  expect(stops[0]).toBe(first);

  await first;
});

test('it reports nothing when a stop ends a fetch', async () => {
  const ctx = setupTest();
  const requested = Promise.withResolvers<void>();

  const server = Bun.serve({
    port: 0,
    fetch: () => {
      requested.resolve();

      return Promise.withResolvers<Response>().promise;
    },
  });

  onTestFinished(() => server.stop(true));

  ctx.background.run('read the menu', (signal) => fetch(server.url, { signal }));

  await requested.promise;

  const result = await ctx.background.stop(5000);

  expect(result).toStrictEqual({ unfinished: [] });
  expect(ctx.onError).not.toHaveBeenCalled();
});

test('it reports nothing when a stop ends a wait of node:timers/promises', async () => {
  const ctx = setupTest();

  ctx.background.run('steep the leaves', waitUntilAborted);

  const result = await ctx.background.stop(5000);

  expect(result).toStrictEqual({ unfinished: [] });
  expect(ctx.onError).not.toHaveBeenCalled();
});

test('it sends a real failure during a stop to onError', async () => {
  const ctx = setupTest();

  const error = new Error('lid stuck');

  ctx.background.run('empty the pot', async (signal) => {
    await waitFor(() => signal.aborted);

    throw error;
  });

  const result = await ctx.background.stop(5000);

  expect(result).toStrictEqual({ unfinished: [] });
  expect(ctx.onError.mock.calls).toStrictEqual([[error, 'empty the pot']]);
});

test('it sends a failure after the limit of a stop to onError', async () => {
  const ctx = setupTest();
  const emptied = Promise.withResolvers<void>();

  const error = new Error('lid stuck');

  ctx.background.run('empty the pot', () => emptied.promise);

  const stopping = ctx.background.stop(5000);

  ctx.clock.advance(5000);

  await stopping;

  emptied.reject(error);

  await waitFor(() => ctx.onError.mock.calls.length > 0);

  expect(ctx.onError.mock.calls).toStrictEqual([[error, 'empty the pot']]);
});

test('it refuses work after a stop and tells onError', async () => {
  const ctx = setupTest();
  const work = mock();

  await ctx.background.stop(5000);

  ctx.background.run('warm the pot', work);

  expect(work).not.toHaveBeenCalled();

  expect(ctx.onError.mock.calls).toStrictEqual([
    [expect.objectContaining({ message: expect.toInclude('did not start') }), 'warm the pot'],
  ]);
});

test('it sends a failure during a stop to onError when its cause cannot be read', async () => {
  const ctx = setupTest();
  const emptied = Promise.withResolvers<void>();

  const error = Object.defineProperty(new Error('lid stuck'), 'cause', {
    get: () => {
      throw new Error('no cause');
    },
  });

  ctx.background.run('empty the pot', () => emptied.promise);

  const stopping = ctx.background.stop(5000);

  emptied.reject(error);

  await stopping;

  // a deep comparison would read the cause
  expect(ctx.onError.mock.calls[0]?.[0]).toBe(error);
});

test('it reads the then of a thenable once and sends its rejection to onError', async () => {
  const ctx = setupTest();

  const result = await runBunScript(`
    const { createBackgroundWork } = await import(${ctx.modulePath});
    const background = createBackgroundWork({
      onError: (error, label) => console.log(label, 'failed:', error.message),
    });
    let reads = 0;
    background.run('brew', () => ({
      get then() {
        reads += 1;
        return reads === 1 ? (_, reject) => {
          console.log('then called');
          reject(new Error('cold'));
        } : undefined;
      },
    }));
    console.log('run returned');
    await background.stop(1000);
    console.log('reads:', reads);
  `);

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: 'run returned\nthen called\nbrew failed: cold\nreads: 1\n',
  });
});

test('it reports the rejection of a promise subclass whose then cannot be read', async () => {
  const ctx = setupTest();

  const result = await runBunScript(`
    const { createBackgroundWork } = await import(${ctx.modulePath});
    class Brew extends Promise {}
    const background = createBackgroundWork({
      onError: (error, label) => console.log(label, 'failed:', error.message),
    });
    const brew = Object.defineProperty(Brew.reject(new Error('cold')), 'then', {
      get() { throw new Error('no then'); },
    });
    background.run('brew', () => brew);
    await background.stop(1000);
  `);

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'brew failed: cold\n' });
});

test('it ends a stop and tells onError when the clock cannot schedule the limit', async () => {
  const ctx = setupTest();

  const error = new Error('no clock');

  const background = createBackgroundWork({
    onError: ctx.onError,
    clock: {
      schedule: () => {
        throw error;
      },
    },
  });

  background.run('warm the pot', () => Promise.withResolvers<void>().promise);

  const result = await background.stop(5000);

  expect(result).toStrictEqual({ unfinished: ['warm the pot'] });
  expect(ctx.onError.mock.calls).toStrictEqual([[error, 'time the limit of a stop']]);
});

test('it ends a stop and tells onError when the clock cannot cancel the limit', async () => {
  const ctx = setupTest();
  const warmed = Promise.withResolvers<void>();

  const error = new Error('no clock');

  const background = createBackgroundWork({
    onError: ctx.onError,
    clock: {
      schedule: () => () => {
        throw error;
      },
    },
  });

  background.run('warm the pot', () => warmed.promise);

  const stopping = background.stop(5000);

  warmed.resolve();

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: [] });
  expect(ctx.onError.mock.calls).toStrictEqual([[error, 'time the limit of a stop']]);
});

test('it neither waits for nor lists work that it refused during a stop', async () => {
  const ctx = setupTest();
  const filled = Promise.withResolvers<void>();

  ctx.onError.mockReturnValue(Promise.withResolvers<void>().promise);
  ctx.background.run('fill the kettle', () => filled.promise);

  const stopping = ctx.background.stop(5000);

  ctx.background.run('warm the pot', () => {});
  filled.resolve();

  const result = await stopping;

  expect(result).toStrictEqual({ unfinished: [] });
});

test.each([
  ['the work rejects', "background.run('brew', () => Promise.reject(new Error('cold')));"],
  ['the work throws', "background.run('brew', () => { throw new Error('cold'); });"],
  ['onError rejects', "rejecting.run('brew', () => Promise.reject(new Error('cold')));"],
  ['onError throws', "throwing.run('brew', () => Promise.reject(new Error('cold')));"],
  [
    'onError rejects for work after a stop',
    "await rejecting.stop(10); rejecting.run('brew', () => {});",
  ],
  [
    'a stop aborts the work',
    "background.run('brew', (signal) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); })); await background.stop(1000);",
  ],
  [
    'the work returns a rejected promise whose then cannot be read',
    "background.run('brew', () => Object.defineProperty(Promise.reject(new Error('cold')), 'then', { get() { throw new Error('no then'); } }));",
  ],
])('it leaves no unhandled rejection in a process when %s', async (_, body) => {
  const ctx = setupTest();

  const script = `
    const { createBackgroundWork } = await import(${ctx.modulePath});
    const background = createBackgroundWork({ onError: () => {} });
    const rejecting = createBackgroundWork({ onError: () => Promise.reject(new Error('lost')) });
    const throwing = createBackgroundWork({ onError: () => { throw new Error('lost'); } });
    ${body}
    console.log('finished');
  `;

  const result = await runBunScript(script);

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'finished\n' });
});
