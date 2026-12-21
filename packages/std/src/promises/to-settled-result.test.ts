import { expect, spyOn, test } from 'bun:test';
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

test('it returns a reason that is not an Error as it was thrown', async () => {
  const reason = { code: 'kettle-cold' };

  const result = await toSettledResult(Promise.reject(reason));

  expect(result.status).toBe('rejected');
  expect(result.status === 'rejected' && result.reason).toBe(reason);
});

test('it returns the value of a fulfilled promise whose then throws', async () => {
  const promise = Promise.resolve(42);

  spyOn(promise, 'then').mockImplementation(() => {
    throw new Error('overridden then');
  });

  const result = await toSettledResult(promise);

  expect(result).toStrictEqual({ status: 'fulfilled', value: 42 });
});
