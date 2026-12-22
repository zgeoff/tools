import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

function setupTest() {
  return { rules: { 'zgeoff/no-void': 'error' } } as const;
}

test('it reports a voided promise through oxlint', async () => {
  const ctx = setupTest();

  const result = await runOxlintTree(
    { 'brew.ts': 'export function startBrew(): void {\n  void Promise.resolve();\n}\n' },
    'brew.ts',
    ctx.rules,
  );

  expect(result).toStrictEqual({ exitCode: 1, stdout: expect.toInclude('zgeoff(no-void)') });
});

test.each([
  ['a voided call', 'void brew();\n'],
  ['a voided async function', 'void (async () => {\n  await brew();\n})();\n'],
  ['void as an arrow body', 'export const run = () => void brew();\n'],
  ['void 0', 'export const cup = void 0;\n'],
])('it reports %s and names both helpers', async (_, source) => {
  const ctx = setupTest();

  const result = await runLintTree({ 'brew.ts': source }, 'brew.ts', ctx.rules);

  const output = result.stdout.replaceAll(/\s+/gu, ' ');

  expect({ exitCode: result.exitCode, output }).toStrictEqual({
    exitCode: 1,
    output: expect.toIncludeMultiple([
      'Await the promise where the caller can wait',
      '`createBackgroundWork({ onError: (error, label) => … })` from `@zgeoff/std`',
      "`ignoreRejection(promise, 'why the failure does not matter')` from `@zgeoff/std`",
      'Where the result is used, keep it `undefined`: write `() => { save(); }` for `() => void save()`',
    ]),
  });
});

test.each([
  ['a rejects chain', 'void expect(brew()).rejects.toThrow();\n'],
  ['an awaitable matcher', 'void expect(brew()).toResolve();\n'],
  ['a soft expect', 'void expect.soft(page).toBeVisible();\n'],
  ['the expect of a namespace', 'void pw.expect(page).toBeVisible();\n'],
  ['a chain in a type wrapper', 'void (expect(brew())!.resolves.toBe(1) as Promise<void>);\n'],
])('it tells the author to await %s under void', async (_, source) => {
  const ctx = setupTest();

  const result = await runLintTree({ 'brew.test.ts': source }, 'brew.test.ts', ctx.rules);

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.toIncludeMultiple([
      'Write `await expect(…)…`, never `void expect(…)…`',
      'Where the result is used, keep it `undefined`.',
    ]),
  });
});

test.each([
  ['a call', "ignoreRejection(expect(brew()).rejects.toThrow(), 'covered elsewhere');\n"],
  ['a member call', "promises.ignoreRejection(expect(brew()).toResolve(), 'covered elsewhere');\n"],
  [
    'a call with a type wrapper',
    "ignoreRejection(expect(brew()).toResolve() as Promise<void>, 'covered elsewhere');\n",
  ],
  [
    'a call with the expect of a namespace',
    "ignoreRejection(pw.expect(brew()).toResolve(), 'covered elsewhere');\n",
  ],
  [
    'a call with type arguments on expect',
    "ignoreRejection((expect<Brew>)(brew()).toResolve(), 'covered elsewhere');\n",
  ],
  [
    'a call with a spread of its arguments',
    "ignoreRejection(...([expect(brew()).toResolve(), 'covered elsewhere'] as const));\n",
  ],
])('it reports an expect chain passed to ignoreRejection in %s', async (_, source) => {
  const ctx = setupTest();

  const result = await runLintTree({ 'brew.test.ts': source }, 'brew.test.ts', ctx.rules);

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.toInclude('never `ignoreRejection(expect(…)…)`'),
  });
});

test.each([
  ['under void', 'void expect(page).toBeVisible();\n', 'never `void expect(…)…`'],
  [
    'passed to ignoreRejection',
    "ignoreRejection(expect(page).toBeVisible(), 'covered elsewhere');\n",
    'never `ignoreRejection(expect(…)…)`',
  ],
])('it reports an expect chain %s in a file that is not a test', async (_, source, advice) => {
  const ctx = setupTest();

  const result = await runLintTree({ 'brew.ts': source }, 'brew.ts', ctx.rules);

  expect(result).toStrictEqual({ exitCode: 1, stdout: expect.toInclude(advice) });
});

test.each([
  ['an awaited promise', 'await brew();\n'],
  ['an awaited expect chain', 'await expect(brew()).toResolve();\n'],
  ['ignoreRejection on a promise', "ignoreRejection(brew(), 'the cup is already poured');\n"],
  ['ignoreRejection with no argument', 'ignoreRejection();\n'],
  ['ignoreRejection on a spread of a variable', 'ignoreRejection(...lost);\n'],
  ['ignoreRejection on a spread with a hole', 'ignoreRejection(...[, expect(cup)]);\n'],
  ['an expect chain passed to another function', 'collect(expect(brew()).toResolve());\n'],
  ['the void type', 'export type Brew = () => void;\n'],
])('it accepts %s', async (_, source) => {
  const ctx = setupTest();

  const result = await runLintTree({ 'brew.ts': source }, 'brew.ts', ctx.rules);

  expect(result).toStrictEqual({ exitCode: 0, stdout: '' });
});
