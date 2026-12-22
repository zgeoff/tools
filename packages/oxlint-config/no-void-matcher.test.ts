import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';

test.each([
  ['a matcher', 'expect(1).toBe(1)'],
  ['a negated matcher', 'expect(1).not.toBe(2)'],
  ['a rejects matcher', 'expect(job).rejects.toThrow()'],
  ['a resolves matcher', 'expect(job).resolves.toBe(1)'],
  ['a negated rejects matcher', 'expect(job).rejects.not.toThrow()'],
  ['a toResolve matcher', 'expect(job).toResolve()'],
  ['a matcher through a string key', "expect(job)['rejects'].toThrow()"],
  ['a matcher called through an optional chain', 'expect(job)?.rejects.toThrow()'],
  ['a matcher under an as wrapper', '(expect(job).rejects.toThrow() as unknown)'],
  ['a matcher under a non-null wrapper', 'expect(job).rejects!.toThrow()!'],
  ['a matcher under a satisfies wrapper', '(expect(job).rejects satisfies unknown).toThrow()'],
  ['an expect under a wrapper', '(expect as typeof expect)(job).rejects.toThrow()'],
  ['an assertion with no matcher', 'expect(job)'],
  ['an instantiated expect', '(expect<Promise<number>>)(job).rejects.toThrow()'],
])('it reports void on %s', async (_, expression) => {
  const source = `export const run = (job: Promise<number>) => {\n  void ${expression};\n};\n`;

  const result = await runLintTree({ 'brew.test.ts': source }, 'brew.test.ts', {
    'zgeoff/no-void-matcher': 'error',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining(
      'zgeoff(no-void-matcher): `void` lets this test move on, so the assertion may never run. Write `await expect(…)…`',
    ),
  });
});

test.each([
  [
    'an aliased expect',
    "import { expect as check } from 'bun:test';\n\nexport const run = (job: Promise<number>) => {\n  void check(job).rejects.toThrow();\n};\n",
  ],
  [
    'an expect read from a namespace import',
    "import * as bunTest from 'bun:test';\n\nexport const run = (job: Promise<number>) => {\n  void bunTest.expect(job).rejects.toThrow();\n};\n",
  ],
  [
    'an expect imported from another module',
    "import { expect } from '@playwright/test';\n\nexport const run = (job: Promise<number>) => {\n  void expect(job).rejects.toThrow();\n};\n",
  ],
  [
    'an expect taken from a test context',
    'export const run = ({ expect }: { expect: (value: number) => { toBe: (other: number) => void } }) => {\n  void expect(1).toBe(1);\n};\n',
  ],
])('it reports void on a matcher of %s', async (_, source) => {
  const result = await runLintTree({ 'brew.test.ts': source }, 'brew.test.ts', {
    'zgeoff/no-void-matcher': 'error',
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining('zgeoff(no-void-matcher)'),
  });
});

test.each([
  [
    'a local function declared as expect',
    'function expect(cups: number) {\n  return Promise.resolve(cups);\n}\n\nvoid expect(1);\n',
  ],
  [
    'a local arrow function named expect',
    'const expect = (cups: number) => Promise.resolve(cups);\n\nvoid expect(1);\n',
  ],
  [
    'a method named expect',
    'export const run = (queue: { expect: () => Promise<void> }) => {\n  void queue.expect();\n};\n',
  ],
  ['a call', 'export const run = (startWork: () => Promise<void>) => {\n  void startWork();\n};\n'],
  ['a value', 'export const run = (job: Promise<number>) => {\n  void job;\n};\n'],
  [
    'a method call',
    'export const run = (queue: { drain: () => Promise<void> }) => {\n  void queue.drain();\n};\n',
  ],
  [
    'a call that takes an assertion',
    'export const run = (track: (value: unknown) => void) => {\n  void track(expect(1));\n};\n',
  ],
  ['a static on expect', 'void expect.assertions(1);\n'],
  [
    'an awaited matcher',
    'export const run = async (job: Promise<number>) => {\n  void (await expect(job).rejects.toThrow());\n};\n',
  ],
  [
    'an awaited matcher with no void',
    'export const run = async (job: Promise<number>) => {\n  await expect(job).rejects.toThrow();\n};\n',
  ],
])('it accepts %s', async (_, source) => {
  const result = await runLintTree({ 'brew.test.ts': source }, 'brew.test.ts', {
    'zgeoff/no-void-matcher': 'error',
  });

  expect(result).toStrictEqual({ exitCode: 0, stdout: '' });
});
