import { expect, expectTypeOf, test } from 'bun:test';
import { runBunScript } from '../test-utils/run-bun-script.ts';
import { ignoreRejection } from './ignore-rejection.ts';

function setupTest() {
  return { modulePath: JSON.stringify(`${import.meta.dir}/ignore-rejection.ts`) };
}

test('it requires a reason and takes a promise that may be missing', () => {
  expectTypeOf(ignoreRejection).parameters.toEqualTypeOf<
    [PromiseLike<unknown> | undefined, string]
  >();
});

test.each([
  ['a promise that rejects', "Promise.reject(new Error('cold'))"],
  ['a missing promise', 'undefined'],
  ['a thenable that throws', "{ then() { throw new Error('cold'); } }"],
  [
    'a rejected promise whose then cannot be read',
    "Object.defineProperty(Promise.reject(new Error('cold')), 'then', { get() { throw new Error('no then'); } })",
  ],
  [
    'a rejected promise subclass whose then cannot be read',
    "Object.defineProperty((class extends Promise {}).reject(new Error('cold')), 'then', { get() { throw new Error('no then'); } })",
  ],
])('it leaves no unhandled rejection in a process for %s', async (_, promise) => {
  const ctx = setupTest();

  const result = await runBunScript(`
    const { ignoreRejection } = await import(${ctx.modulePath});
    ignoreRejection(${promise}, 'the brew is already lost');
    console.log('finished');
  `);

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'finished\n' });
});
