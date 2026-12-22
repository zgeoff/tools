import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

test.each([
  ['Bun.sleep', "test('it brews', async () => {\n  await Bun.sleep(50);\n});\n"],
  ['Bun.sleepSync', "test('it brews', () => {\n  Bun.sleepSync(50);\n});\n"],
  [
    'a setTimeout in a new Promise',
    "test('it brews', async () => {\n  await new Promise((resolve) => setTimeout(resolve, 50));\n});\n",
  ],
  [
    'a globalThis.setTimeout in a new Promise',
    "test('it brews', async () => {\n  await new Promise((resolve) => {\n    globalThis.setTimeout(resolve, 50);\n  });\n});\n",
  ],
  [
    'the setTimeout of node:timers/promises',
    "import { setTimeout as sleep } from 'node:timers/promises';\n\ntest('it brews', async () => {\n  await sleep(50);\n});\n",
  ],
  [
    'the setTimeout of a timers/promises namespace',
    "import * as timers from 'node:timers/promises';\n\ntest('it brews', async () => {\n  await timers.setTimeout(50);\n});\n",
  ],
  [
    'the setTimeout of a timers/promises default import',
    "import timers from 'node:timers/promises';\n\ntest('it brews', async () => {\n  await timers.setTimeout(50);\n});\n",
  ],
  [
    'the sleep of the bun module',
    "import { sleep } from 'bun';\n\ntest('it brews', async () => {\n  await sleep(50);\n});\n",
  ],
  [
    'the sleepSync of a bun namespace',
    "import * as bun from 'bun';\n\ntest('it brews', () => {\n  bun.sleepSync(50);\n});\n",
  ],
  [
    'a sleep in a helper whose name is not a wait helper',
    "test('it brews', async () => {\n  const pause = () => Bun.sleep(50);\n\n  await pause();\n});\n",
  ],
])('it reports %s in a test file', async (_, body) => {
  const source = `import { test } from 'bun:test';\n${body}`;

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
  expect(result.stdout).toInclude('inside a wait helper named `waitFor…` or `waitUntil…`');
});

test.each([
  'advance a fake clock (`createFakeClock` and `runClockUntil` from `@zgeoff/testing/clock`)',
  'wait on a later event that proves it did not',
  'poll its output inside a wait helper',
])('it tells the agent to %s', async (fix) => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it brews', async () => {\n  await Bun.sleep(50);\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.stdout.replaceAll(/\s+/gu, ' ')).toInclude(fix);
});

test.each([
  [
    'a sleep inside a waitFor helper',
    "test('it brews', async () => {\n  const waitForBoil = async (isBoiling: () => boolean) => {\n    while (!isBoiling()) {\n      await Bun.sleep(10);\n    }\n  };\n\n  await waitForBoil(() => true);\n});\n",
  ],
  [
    'a wrapped setTimeout inside a waitUntil method',
    "async function setupTest() {\n  return {\n    async waitUntilIdle() {\n      await new Promise((resolve) => setTimeout(resolve, 10));\n    },\n  };\n}\n\ntest('it brews', async () => {\n  const ctx = await setupTest();\n\n  await ctx.waitUntilIdle();\n});\n",
  ],
  [
    'a setTimeout outside a promise',
    "test('it brews', () => {\n  const timer = setTimeout(() => {}, 10);\n\n  clearTimeout(timer);\n});\n",
  ],
  [
    'a setInterval from node:timers/promises',
    "import { setInterval } from 'node:timers/promises';\n\ntest('it brews', () => {\n  expect(setInterval).toBeFunction();\n});\n",
  ],
])('it accepts %s', async (_, body) => {
  const source = `import { expect, test } from 'bun:test';\n${body}`;

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test.each([
  ['a rate comment', '  // rate: one order every 50 ms\n  await Bun.sleep(50);\n'],
  [
    'a fault comment',
    '  // fault: drop the link 200 ms into the upload\n  await Bun.sleep(200);\n',
  ],
  [
    'a fault comment above a statement that wraps setTimeout',
    '  // fault: kill the worker mid-checkout\n  await new Promise((resolve) => setTimeout(resolve, 30));\n',
  ],
])('it accepts a scenario delay with %s in an e2e test', async (_, body) => {
  const source = `import { test } from 'bun:test';\n\ntest('it survives', async () => {\n${body}});\n`;

  const result = await runLintTree(
    { 'e2e/journey-kettle.test.ts': source },
    'e2e/journey-kettle.test.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it accepts a scenario delay in a package whose folder ends in -e2e', async () => {
  const path = 'packages/kettle-e2e/src/journey-kettle.test.ts';

  const source =
    "import { test } from 'bun:test';\n\ntest('it survives', async () => {\n  // rate: one order every 50 ms\n  await Bun.sleep(50);\n});\n";

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/no-test-sleep': 'error' });

  expect(result.exitCode).toBe(0);
});

test.each([
  ['with no comment', 'e2e/journey-kettle.test.ts', '  await Bun.sleep(50);\n'],
  [
    'with a comment that names no rate or fault',
    'e2e/journey-kettle.test.ts',
    '  // let the kettle settle\n  await Bun.sleep(50);\n',
  ],
  [
    'with a rate comment a line too far above',
    'e2e/journey-kettle.test.ts',
    '  // rate: one order every 50 ms\n\n  await Bun.sleep(50);\n',
  ],
  [
    'with a rate comment in a block comment',
    'e2e/journey-kettle.test.ts',
    '  /* rate: one order every 50 ms */\n  await Bun.sleep(50);\n',
  ],
  [
    'with a rate comment outside an e2e folder',
    'src/kettle.test.ts',
    '  // rate: one order every 50 ms\n  await Bun.sleep(50);\n',
  ],
])('it reports a delay %s', async (_, path, body) => {
  const source = `import { test } from 'bun:test';\n\ntest('it survives', async () => {\n${body}});\n`;

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/no-test-sleep': 'error' });

  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
});

test.each([
  [
    'a rate comment above an unbraced if whose body is the sleep',
    '  // rate: one order every 50 ms\n  if (Date.now() > 0)\n    await Bun.sleep(50);\n',
  ],
  [
    'a fault comment above a sleep in a switch case label',
    '  switch (1) {\n    // fault: drop the link\n    case await Bun.sleep(50):\n      break;\n  }\n',
  ],
])('it reports %s', async (_, body) => {
  const source = `import { test } from 'bun:test';\n\ntest('it survives', async () => {\n${body}});\n`;

  const result = await runLintTree(
    { 'e2e/journey-kettle.test.ts': source },
    'e2e/journey-kettle.test.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
});

test('it accepts a rate comment above the unbraced body of an if', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it survives', async () => {\n  if (Date.now() > 0)\n    // rate: one order every 50 ms\n    await Bun.sleep(50);\n});\n";

  const result = await runLintTree(
    { 'e2e/journey-kettle.test.ts': source },
    'e2e/journey-kettle.test.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it reads the comment line across carriage-return line endings', async () => {
  const source =
    "import { test } from 'bun:test';\r\n\r\ntest('it survives', async () => {\r\n  // rate: one order every 50 ms\r\n  await Bun.sleep(50);\r\n});\r\n";

  const result = await runLintTree(
    { 'e2e/journey-kettle.test.ts': source },
    'e2e/journey-kettle.test.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it reports a rate comment in a file whose name only holds e2e and a backslash', async () => {
  const path = String.raw`e2e\journey-kettle.test.ts`;

  const source =
    "import { test } from 'bun:test';\n\ntest('it survives', async () => {\n  // rate: one order every 50 ms\n  await Bun.sleep(50);\n});\n";

  const result = await runLintTree({ [path]: source }, path, { 'zgeoff/no-test-sleep': 'error' });

  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
});

test('it names the scenario delay exception in its message', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it brews', async () => {\n  await Bun.sleep(50);\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.stdout.replaceAll(/\s+/gu, ' ')).toInclude('`// rate: …` or `// fault: …` comment');
});

test('it reports a sleep in a lane suite, which keeps the wait rule', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it brews', async () => {\n  await Bun.sleep(50);\n});\n";

  const result = await runLintTree({ 'kettle.browser.test.ts': source }, 'kettle.browser.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
});

test('it accepts a sleep in a file that is not a test file', async () => {
  const result = await runLintTree(
    { 'kettle.ts': 'export async function runBrew() {\n  await Bun.sleep(50);\n}\n' },
    'kettle.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it reads a wait helper name only at a camelCase boundary', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it brews', async () => {\n  const waitForward = () => Bun.sleep(50);\n\n  await waitForward();\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
});

test.each([
  ['a string literal', "const script = 'SLEEP 1';\n"],
  ['a decimal duration', "const script = 'SLEEP 0.3';\n"],
  ['a duration with a unit', "const script = 'SLEEP 2s';\n"],
  ['a duration just under 5 seconds', "const script = 'SLEEP 4.9';\n"],
  ['a sleep after a newline', "const script = 'echo ready\\nSLEEP 2';\n"],
  ['a sleep after a semicolon', "const script = 'echo ready; SLEEP 1';\n"],
  ['a sleep after &&', "const script = 'echo ready && SLEEP 1';\n"],
  ['a sleep after ||', "const script = 'false || SLEEP 1';\n"],
  ['a template literal', 'const script = `echo ready; SLEEP 1`;\n'],
  ['a Bun shell template', 'const out = await $`SLEEP 1`.text();\n'],
])('it reports %s of shell text in a test file', async (_, body) => {
  const source = `import { test } from 'bun:test';\n${body.replaceAll('SLEEP', 'sleep')}`;

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
  expect(result.stdout.replaceAll(/\s+/gu, ' ')).toInclude('wait on its output with `waitFor`');
});

test.each([
  ['a zero duration', "const script = 'SLEEP 0';\n"],
  ['a 5 second idle process', "const script = 'SLEEP 5';\n"],
  ['a 30 second idle process', "const script = 'SLEEP 30 & echo started; wait';\n"],
  ['a duration in minutes', "const script = 'SLEEP 1m';\n"],
  ['a zero decimal duration', "const script = 'SLEEP 0.0s';\n"],
  ['the word asleep', "const script = 'echo fell aSLEEP 1';\n"],
  ['the word sleeping', "const script = 'SLEEPing 1';\n"],
  ['sleep as an argument', "const script = 'echo SLEEP 1';\n"],
  ['prose in a test title', "test('SLEEP 1 second is not run', () => {});\n"],
  ['prose in a template title', 'test(`SLEEP 1 second is not run`, () => {});\n'],
  ['prose in an each title', "test.each([1])('SLEEP 1 for %s', () => {});\n"],
])('it accepts %s in a test file', async (_, body) => {
  const source = `import { test } from 'bun:test';\n${body.replaceAll('SLEEP', 'sleep')}`;

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it accepts shell sleep text in a file that is not a test file', async () => {
  const result = await runLintTree(
    { 'kettle.ts': "export const script = 'sleep 1';\n" },
    'kettle.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it accepts a shell sleep with a rate comment above it in an e2e test', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it survives', async () => {\n  // rate: one job per second\n  const script = 'sleep 1';\n});\n";

  const result = await runLintTree(
    { 'e2e/journey-kettle.test.ts': source },
    'e2e/journey-kettle.test.ts',
    { 'zgeoff/no-test-sleep': 'error' },
  );

  expect(result.exitCode).toBe(0);
});

test('it accepts a duration that continues into an interpolation', async () => {
  const source =
    "import { test } from 'bun:test';\n\ntest('it brews', async () => {\n  const count = 0;\n  const script = `sleep 1$" +
    '{count}`;\n});\n';

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/no-test-sleep': 'error',
  });

  expect(result.exitCode).toBe(0);
});

test('it reports a sleep in a test file, through oxlint', async () => {
  const result = await runOxlintTree(
    {
      'kettle.test.ts':
        "import { test } from 'bun:test';\n\ntest('it brews', async () => {\n  await Bun.sleep(50);\n});\n",
    },
    'kettle.test.ts',
    {
      'zgeoff/no-test-sleep': 'error',
    },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-test-sleep)');
});
