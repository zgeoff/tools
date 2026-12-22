import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';

function setupTest() {
  return {
    lint: (source: string) =>
      runLintTree({ 'brew.ts': source }, 'brew.ts', {
        'zgeoff/no-then-rejection-handler': 'error',
      }),
  };
}

test.each([
  [
    'a two-argument then',
    'export const run = (job: Promise<number>) => job.then((n) => n, () => 0);\n',
  ],
  [
    'a then with an undefined success handler',
    'export const run = (job: Promise<number>) => job.then(undefined, () => 0);\n',
  ],
  [
    'a then with three arguments',
    'export const run = (job: Promise<number>, a: never, b: never) => job.then((n) => n, a, b);\n',
  ],
  [
    'a two-argument then through a string key',
    "export const run = (job: Promise<number>) => job['then']((n) => n, () => 0);\n",
  ],
  [
    'a two-argument then through a template key',
    'export const run = (job: Promise<number>) => job[`then`]((n) => n, () => 0);\n',
  ],
  [
    'a then called through a satisfies wrapper',
    'export const run = (job: Promise<number>) => (job.then satisfies typeof job.then)(undefined, () => 0);\n',
  ],
  [
    'a then called with a spread of the handlers',
    'export const run = (job: Promise<number>) => job.then(...([undefined, () => 0] as const));\n',
  ],
])('it reports %s in a source file and names toSettledResult', async (_, source) => {
  const result = await runLintTree({ 'brew.ts': source }, 'brew.ts', {
    'zgeoff/no-then-rejection-handler': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-then-rejection-handler)');

  expect(result.stdout.replaceAll(/\s+/gu, ' ')).toInclude(
    'Turn the failure into a value with `toSettledResult` from `@zgeoff/std` and branch on its `status`',
  );

  expect(result.stdout.replaceAll(/\s+/gu, ' ')).toInclude('`.catch()` is the wrong fix');
});

test('it tells a test file to assert the rejection with expect rejects', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it fails', async () => {\n  const error = await Promise.reject(new Error('cold')).then(() => undefined, (e: unknown) => e);\n\n  void error;\n});\n";

  const result = await runLintTree({ 'brew.test.ts': source }, 'brew.test.ts', {
    'zgeoff/no-then-rejection-handler': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-then-rejection-handler)');
  expect(result.stdout).toInclude('Assert the rejection with `await expect(promise).rejects…`');
  expect(result.stdout).not.toInclude('toSettledResult');
});

test.each([
  ['a one-argument then', 'export const run = (job: Promise<number>) => job.then((n) => n + 1);\n'],
  ['a catch', 'export const run = (job: Promise<number>) => job.catch(() => 0);\n'],
  ['a finally', 'export const run = (job: Promise<number>) => job.finally(() => {});\n'],
  [
    'a then called with a spread of one handler',
    'export const run = (job: Promise<number>) => job.then(...([(n: number) => n + 1] as const));\n',
  ],
])('it accepts %s', async (_, source) => {
  const result = await runLintTree({ 'brew.ts': source }, 'brew.ts', {
    'zgeoff/no-then-rejection-handler': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it reports a two-argument then called through an instantiation', async () => {
  const source =
    'export const run = (job: Promise<number>) => (job.then<number>)((n) => n, () => 0);\n';

  const ctx = setupTest();

  const result = await ctx.lint(source);

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-then-rejection-handler)'),
  });
});
