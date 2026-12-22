import { expect, expectTypeOf, test } from 'bun:test';
import { runBunScript } from '../test-utils/run-bun-script.ts';
import { ignoreRejection } from './ignore-rejection.ts';

test('it requires a reason and takes a promise that may be missing', () => {
  expectTypeOf(ignoreRejection).parameters.toEqualTypeOf<
    [PromiseLike<unknown> | undefined, string]
  >();
});

test.each([
  ['a promise that rejects', "Promise.reject(new Error('cold'))"],
  ['a missing promise', 'undefined'],
  ['a thenable that throws', "{ then() { throw new Error('cold'); } }"],
])('it leaves no unhandled rejection in a process for %s', async (_, promise) => {
  const modulePath = JSON.stringify(`${import.meta.dir}/ignore-rejection.ts`);

  const result = await runBunScript(`
    const { ignoreRejection } = await import(${modulePath});
    ignoreRejection(${promise}, 'the brew is already lost');
    await Bun.sleep(5);
    console.log('finished');
  `);

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'finished\n' });
});
