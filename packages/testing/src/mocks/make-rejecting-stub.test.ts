import { expect, test } from 'bun:test';
import { makeRejectingStub } from './make-rejecting-stub.ts';

test('it records each call and rejects with the failure', async () => {
  const failure = new Error('the group still runs');

  const runTests = makeRejectingStub(failure);

  await expect(runTests(['.browser.test.ts'])).rejects.toBe(failure);

  expect(runTests).toHaveBeenCalledExactlyOnceWith(['.browser.test.ts']);
});
