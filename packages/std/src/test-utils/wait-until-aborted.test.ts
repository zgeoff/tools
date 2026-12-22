import { expect, test } from 'bun:test';
import { waitUntilAborted } from './wait-until-aborted.ts';

test("it rejects on the abort with an error whose cause is the signal's reason", async () => {
  const controller = new AbortController();

  const waiting = waitUntilAborted(controller.signal);

  const reason = new Error('kettle off');

  controller.abort(reason);

  await expect(waiting).rejects.toMatchObject({
    name: 'AbortError',
    cause: reason,
  });
});
