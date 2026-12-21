import { expect, test } from 'bun:test';
import { toSettledResult } from './to-settled-result.ts';

test('it returns the value of a fulfilled promise', async () => {
  const result = await toSettledResult(Promise.resolve({ steeped: 'oolong' }));

  expect(result).toStrictEqual({ status: 'fulfilled', value: { steeped: 'oolong' } });
});

test('it returns the Error that a promise rejected with', async () => {
  const reason = new Error('kettle cold');

  const result = await toSettledResult(Promise.reject(reason));

  expect(result.status).toBe('rejected');
  expect(result.status === 'rejected' && result.reason).toBe(reason);
});
