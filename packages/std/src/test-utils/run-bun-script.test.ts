import { expect, test } from 'bun:test';
import { runBunScript } from './run-bun-script.ts';

test('it returns the output of a script that ends', async () => {
  const result = await runBunScript("console.log('steeped');");

  expect(result).toStrictEqual({ exitCode: 0, stdout: 'steeped\n' });
});

test('it exits with 1 on an unhandled rejection', async () => {
  const result = await runBunScript("Promise.reject(new Error('cold')); console.log('steeped');");

  expect(result).toStrictEqual({ exitCode: 1, stdout: 'steeped\n' });
});
