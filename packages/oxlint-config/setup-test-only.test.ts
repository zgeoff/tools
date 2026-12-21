import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

test('it accepts a test file of imports, types, setupTest and test calls', async () => {
  const source =
    "import { expect, test } from 'bun:test';\nimport type { Kettle } from './kettle';\n\ntype Reading = Readonly<{ celsius: number }>;\n\ninterface Brew {\n  kettle: Kettle;\n}\n\nfunction setupTest() {\n  return { reading: { celsius: 90 } satisfies Reading };\n}\n\ntest('it boils', () => {\n  const ctx = setupTest();\n\n  expect(ctx.reading.celsius).toBe(90);\n});\n\ntest.each([[1, 2]])('it adds %d', (left, right) => {\n  expect(left + 1).toBe(right);\n});\n\ntest.skipIf(process.platform === 'win32')('it steeps', () => {});\n\ntest.if(process.platform === 'linux')('it pours', () => {});\n\ntest.skipIf(false).each([[1]])('it chains %d', () => {});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test('it accepts a mod check file whose test comes from claude-code/testing', async () => {
  const source =
    "import { expect, test } from 'claude-code/testing';\n\nfunction setupTest() {\n  return { cups: 2 };\n}\n\ntest('it pours', () => {\n  const ctx = setupTest();\n\n  expect(ctx.cups).toBe(2);\n});\n";

  const result = await runLintTree({ 'teapot.test.ts': source }, 'teapot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test.each([
  [
    'a test and a modifier from @playwright/test',
    "import { test } from '@playwright/test';\n\ntest.use({ locale: 'fr' });\n\ntest.describe.configure({ mode: 'serial' });\n\ntest.fixme(({ browserName }) => browserName === 'webkit', 'no kettle');\n\ntest('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    {},
  ],
  [
    'a test renamed on import from @playwright/test',
    "import { test as spec } from '@playwright/test';\n\nspec.use({ locale: 'fr' });\n\nspec('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    {},
  ],
  [
    'a test from a local module built with Playwright extend',
    "import { test } from './fixtures';\n\ntest.use({ locale: 'fr' });\n\ntest('it pours', async ({ kettle }) => {\n  await kettle.boil();\n});\n",
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n});\n",
    },
  ],
  [
    'a file-level test.skip with a condition function on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.skip(({ browserName }) => browserName === 'webkit', 'no kettle');\n\ntest('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    {},
  ],
  [
    'a file-level test.fixme with a condition function on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.fixme(({ browserName }) => browserName === 'webkit', 'no kettle');\n\ntest('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    {},
  ],
  [
    'a file-level test.fail with a condition function on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.fail(({ browserName }) => browserName === 'webkit', 'no kettle');\n\ntest('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    {},
  ],
  [
    'a file-level test.slow with a condition function on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.slow(({ browserName }) => browserName === 'webkit', 'no kettle');\n\ntest('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    {},
  ],
  [
    'a describeSceneChecks call from @zgeoff/storyboard/checks',
    "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\n\ndescribeSceneChecks(import.meta.dir);\n",
    {},
  ],
  [
    'a describeFrameChecks call from @zgeoff/storyboard/browser',
    "import { describeFrameChecks } from '@zgeoff/storyboard/browser';\n\ndescribeFrameChecks(import.meta.dir);\n",
    {},
  ],
  [
    'a describeFrameChecks call renamed on import',
    "import { describeFrameChecks as checkFrames } from '@zgeoff/storyboard/browser';\n\ncheckFrames(import.meta.dir);\n",
    {},
  ],
  [
    'a describeSceneChecks call renamed on import',
    "import { describeSceneChecks as checkScenes } from '@zgeoff/storyboard/checks';\n\ncheckScenes(import.meta.dir);\n",
    {},
  ],
])('it accepts %s as a module-level test call', async (_, source, extra) => {
  const result = await runLintTree({ ...extra, 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toInclude('setup-test-only');
});

test.each([
  [
    'a call of another function',
    "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\nimport { registerScenes } from './scenes';\n\ndescribeSceneChecks(import.meta.dir);\nregisterScenes(import.meta.dir);\n",
    '5:1',
  ],
  [
    'a describeFrameChecks from the checks entry',
    "import { describeFrameChecks } from '@zgeoff/storyboard/checks';\n\ndescribeFrameChecks(import.meta.dir);\n",
    '3:1',
  ],
  [
    'a skipped suite, test.describe.skip with a function',
    "import { test } from '@playwright/test';\n\ntest.describe.skip(() => {\n  test('it pours', () => {});\n});\n",
    '3:1',
  ],
  [
    'a describeSceneChecks from the browser entry',
    "import { describeSceneChecks } from '@zgeoff/storyboard/browser';\n\ndescribeSceneChecks(import.meta.dir);\n",
    '3:1',
  ],
  [
    'a describeSceneChecks from another module',
    "import { describeSceneChecks } from './scenes';\n\ndescribeSceneChecks(import.meta.dir);\n",
    '3:1',
  ],
  [
    'a test call beside a Playwright test import from a module that only re-exports',
    "import { test } from './plain';\n\ntest.use({ locale: 'fr' });\n",
    '3:1',
  ],
  [
    'test.only on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.only('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:1',
  ],
  [
    'test.skip on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.skip('it pours', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:1',
  ],
  [
    'a matcher call on a Playwright test',
    "import { test } from '@playwright/test';\n\ntest.expect(1).toBe(1);\n",
    '3:1',
  ],
  [
    'a call of a Playwright test that the file builds with extend',
    "import { test as base } from '@playwright/test';\n\nconst spec = base.extend({});\n\nspec.use({ locale: 'fr' });\n",
    '3:1',
  ],
  [
    'a method of describeSceneChecks',
    "import { describeSceneChecks } from '@zgeoff/storyboard/checks';\n\ndescribeSceneChecks.call(null, import.meta.dir);\n",
    '3:1',
  ],
])('it reports %s at module level', async (_, source, at) => {
  const result = await runLintTree(
    {
      'plain.ts': "export { test } from 'bun:test';\n",
      'kettle.test.ts': source,
    },
    'kettle.test.ts',
    { 'zgeoff/setup-test-only': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude(`kettle.test.ts:${at}: error zgeoff(setup-test-only)`);
});

test('it flags only the second function beside setupTest in a mod check file', async () => {
  const source =
    "import { test } from 'claude-code/testing';\n\nfunction setupTest() {\n  return {};\n}\n\nfunction readPot() {\n  return 2;\n}\n\ntest('it pours', () => {});\n";

  const result = await runOxlintTree({ 'teapot.test.ts': source }, 'teapot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `readPot`');
  expect(result.stdout).not.toInclude('Move this statement into a test or `setupTest()`');
});

test.each([
  ['a module-level const', 'const pot = { cups: 2 };\n', 'pot'],
  ['a module-level let', 'let pot = 2;\n', 'pot'],
  ['a module-level var', 'var pot = 2;\n', 'pot'],
  ['a helper function', 'function buildPot() {\n  return { cups: 2 };\n}\n', 'buildPot'],
  ['a class', 'class Pot {}\n', 'Pot'],
  ['an enum', 'enum Pot {\n  Small,\n}\n', 'Pot'],
  [
    'a second function beside setupTest',
    'function setupTest() {\n  return {};\n}\n\nfunction readPot() {\n  return 2;\n}\n',
    'readPot',
  ],
  [
    'a second setupTest',
    'function setupTest() {\n  return {};\n}\n\nfunction setupTest() {\n  return {};\n}\n',
    'setupTest',
  ],
])('it flags %s and names it', async (_, declaration, name) => {
  const source = `import { test } from 'bun:test';\n\n${declaration}\ntest('it pours', () => {});\n`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('setup-test-only');
  expect(result.stdout).toInclude(`Remove the module-level \`${name}\``);
});

test('it names the three ways out of a module-level declaration', async () => {
  const source =
    "import { test } from 'bun:test';\n\nconst cups = 2;\n\ntest('it pours', () => {});\n";

  const result = await runLintTree({ 'pot.test.tsx': source }, 'pot.test.tsx', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Inline it where it is used');
  expect(result.stdout).toInclude('swap it for a registered matcher');
  expect(result.stdout).toInclude('move it to the shared test utils with tests of its own');
});

test.each([
  ['an exported const', 'export const cups = 2;\n'],
  ['an exported type', 'export type Cups = number;\n'],
])('it flags %s at module level', async (_, statement) => {
  const source = `import { test } from 'bun:test';\n\n${statement}\ntest('it pours', () => {});\n`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Move this statement into a test or `setupTest()`');
});

test.each([
  ['skip', "test.skip('it pours', () => {});\n"],
  ['todo', "test.todo('it pours');\n"],
  ['only', "test.only('it pours', () => {});\n"],
  ['failing', "test.failing('it pours', () => {});\n"],
  ['skip', "test.skip.each([1])('it pours %d cups', () => {});\n"],
])('it points a module-level test.%s at skipIf', async (modifier, statement) => {
  const source = `import { test } from 'bun:test';\n\n${statement}`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);

  expect(result.stdout).toInclude(
    `\`test.${modifier}\` is banned: use \`test.skipIf(<condition>)\` for a skip.`,
  );

  expect(result.stdout).not.toInclude('Move this statement into a test');
});

test.each([
  ["test.concurrent('it pours', () => {});\n"],
  ["test.concurrent.each([1])('it pours %d cups', () => {});\n"],
  ["test.skip.concurrent('it pours', () => {});\n"],
])('it tells a module-level %p that tests run in order', async (statement) => {
  const source = `import { test } from 'bun:test';\n\n${statement}`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);

  expect(result.stdout).toInclude(
    '`test.concurrent` is banned: tests that use `onTestFinished` run in order.',
  );
});

test.each([
  ['a default import', "import test from './runner';\n"],
  ['a namespace import', "import * as test from './runner';\n"],
  ['a function declaration', 'function test(callback: () => void) {\n  callback();\n}\n'],
  ['a const', 'const test = (callback: () => void) => callback();\n'],
  ['a class', 'class test {}\n'],
])('it flags a call of a module binding named test that %s defines', async (_, binding) => {
  const source = `${binding}\ntest(() => {});\n`;

  const result = await runLintTree({ 'hooks.test.ts': source }, 'hooks.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Move this statement into a test or `setupTest()`');
});

test.each([
  ['an if', '  if (options.hot) {\n    return { kettle: options.kettle };\n  }\n', '`if`'],
  [
    'an if in a loop',
    '  for (const cup of options.cups) {\n    if (cup.full) {\n      pour(cup);\n    }\n  }\n',
    '`if`',
  ],
  [
    'an if in a block',
    '  {\n    if (options.hot) {\n      pour(options.kettle);\n    }\n  }\n',
    '`if`',
  ],
  ['a ternary', '  const water = options.hot ? boil() : pour();\n', 'ternary'],
  [
    'a spread ternary with no empty arm',
    '  const pot = { ...(options.hot ? { heat: 100 } : { heat: 20 }) };\n',
    'ternary',
  ],
  [
    'a ternary with an empty arm outside a spread',
    '  const pot = options.lid === undefined ? {} : { lid: options.lid };\n',
    'ternary',
  ],
  [
    'an array spread ternary with an empty object arm',
    '  const cups = [...(options.hot ? {} : options.cups)];\n',
    'ternary',
  ],
  [
    'a call spread ternary with an empty object arm',
    '  pour(...(options.hot ? {} : options.cups));\n',
    'ternary',
  ],
  [
    'a ternary in an arm of an optional spread',
    '  const pot = { ...(options.lid === undefined ? {} : { lid: options.hot ? 100 : 20 }) };\n',
    'ternary',
  ],
])('it flags %s in the body of setupTest', async (_, branch, name) => {
  const source = `import { test } from 'bun:test';\n\nfunction setupTest(options) {\n${branch}\n  return {};\n}\n\ntest('it pours', () => {});\n`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude(`Move the case this ${name} picks into the test that needs it`);
  expect(result.stdout).toInclude('the testing skill gives `setupTest()` no `if` and no ternary');
});

test('it flags an if chain in setupTest once', async () => {
  const source =
    "import { test } from 'bun:test';\n\nfunction setupTest(size) {\n  if (size === 'small') {\n    return { cups: 1 };\n  } else if (size === 'large') {\n    return { cups: 8 };\n  }\n\n  return { cups: 4 };\n}\n\ntest('it pours', () => {});\n";

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout.split('Move the case this `if` picks')).toHaveLength(2);
});

test.each([
  ['a ?? default', '  const clock = options.clock ?? buildClock();\n'],
  ['an && guard', '  const lid = options.hot && buildLid();\n'],
  ['an || fallback', '  const cups = options.cups || 4;\n'],
  [
    'an optional spread with the empty object first',
    '  const pot = { ...(options.lid === undefined ? {} : { lid: options.lid }) };\n',
  ],
  [
    'an optional spread with the empty object last',
    '  const pot = buildPot({ ...(options.lid === undefined ? { lid: buildLid() } : {}) });\n',
  ],
  [
    'an if in a stub callback',
    '  const pour = (cup) => {\n    if (cup.full) {\n      return 0;\n    }\n\n    return 1;\n  };\n',
  ],
  [
    'a ternary in a function expression',
    '  const boil = function () {\n    return options.hot ? 100 : 20;\n  };\n',
  ],
  [
    'a ternary in an object method',
    '  const kettle = {\n    read() {\n      return options.hot ? 100 : 20;\n    },\n  };\n',
  ],
  [
    'an if in an async dispose method',
    '  const pot = {\n    async [Symbol.asyncDispose]() {\n      if (options.hot) {\n        await cool();\n      }\n    },\n  };\n',
  ],
])('it accepts %s in setupTest', async (_, wiring) => {
  const source = `import { test } from 'bun:test';\n\nfunction setupTest(options) {\n${wiring}\n  return {};\n}\n\ntest('it pours', () => {});\n`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test.each([
  [
    'a test body',
    "function setupTest() {\n  return {};\n}\n\ntest('it pours', () => {\n  const cups = process.env['CUPS'] ? 2 : 1;\n\n  if (cups > 1) {\n    pour();\n  }\n});\n",
  ],
  [
    'a module-level helper',
    'function readPot(hot) {\n  if (hot) {\n    return 100;\n  }\n\n  return hot ? 1 : 0;\n}\n',
  ],
  [
    'a function declared in setupTest',
    'function setupTest() {\n  function pour(cup) {\n    if (cup.full) {\n      return 0;\n    }\n\n    return 1;\n  }\n\n  return { pour };\n}\n',
  ],
])('it leaves a branch in %s to other rules', async (_, code) => {
  const source = `import { test } from 'bun:test';\n\n${code}\ntest('it boils', () => {});\n`;

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('Move the case this');
});

test('it leaves a branch in setupTest of a file that is no test file', async () => {
  const source =
    'export function setupTest(hot) {\n  if (hot) {\n    return 100;\n  }\n\n  return hot ? 1 : 0;\n}\n';

  const result = await runLintTree({ 'pot.ts': source }, 'pot.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test('it accepts a skip gate that only skipIf arguments read', async () => {
  const source =
    "import { test } from 'bun:test';\nimport { probeKettle } from './probe-kettle';\n\n// skipIf takes a boolean and has no in-body skip\nconst hasKettle = await probeKettle();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n\ntest.skipIf(!hasKettle)('it whistles', () => {});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test('it accepts a gate derived from the probe when only skipIf reads the derived gate', async () => {
  const source =
    "import { test } from 'bun:test';\nimport { probeKettle } from './probe-kettle';\n\n// skipIf takes a boolean and has no in-body skip\nconst hasKettle = await probeKettle();\nconst skipBoil = !hasKettle || process.platform === 'win32';\n\ntest.skipIf(skipBoil)('it boils', () => {});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test('it flags a skip gate that a test body reads', async () => {
  const source =
    "import { expect, test } from 'bun:test';\nimport { probeKettle } from './probe-kettle';\n\nconst hasKettle = await probeKettle();\n\ntest.skipIf(!hasKettle)('it boils', () => {\n  expect(hasKettle).toBeTrue();\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `hasKettle`');
});

test('it flags a gate derived from a probe that a test body reads', async () => {
  const source =
    "import { expect, test } from 'bun:test';\nimport { probeKettle } from './probe-kettle';\n\nconst hasKettle = await probeKettle();\nconst skipBoil = !hasKettle;\n\ntest.skipIf(skipBoil)('it boils', () => {\n  expect(hasKettle).toBeTrue();\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `hasKettle`');
  expect(result.stdout).not.toInclude('Remove the module-level `skipBoil`');
});

test('it accepts a destructured probe whose every member only skipIf arguments read', async () => {
  const source =
    "import { test } from 'bun:test';\nimport { probeKitchen } from './probe-kitchen';\n\n// skipIf takes a boolean and has no in-body skip\nconst { hasKettle, hasStove } = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n\ntest.skipIf(!hasStove)('it simmers', () => {});\n";

  const result = await runLintTree({ 'kitchen.test.ts': source }, 'kitchen.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test('it flags a destructured probe with a member that nothing reads', async () => {
  const source =
    "import { test } from 'bun:test';\nimport { probeKitchen } from './probe-kitchen';\n\nconst { hasKettle, readStove } = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n";

  const result = await runLintTree({ 'kitchen.test.ts': source }, 'kitchen.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('readStove');
});

test('it flags consts that only read each other', async () => {
  const source =
    "import { test } from 'bun:test';\n\nconst first = () => second;\nconst second = () => first;\n\ntest('it pours', () => {});\n";

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `first`');
  expect(result.stdout).toInclude('Remove the module-level `second`');
});

test('it flags a helper that only another helper reads', async () => {
  const source =
    "import { expect, test } from 'bun:test';\n\nconst cups = 2;\nconst doubled = cups * 2;\n\ntest('it pours', () => {\n  expect(doubled).toBe(4);\n});\n";

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `cups`');
  expect(result.stdout).toInclude('Remove the module-level `doubled`');
});

test('it flags a gate that only a skipIf inside setupTest reads', async () => {
  const source =
    "import { test } from 'bun:test';\n\nconst hasKettle = true;\n\nfunction setupTest() {\n  return test.skipIf(hasKettle);\n}\n\ntest('it boils', () => {\n  setupTest();\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `hasKettle`');
});

test('it flags a probe that only a function inside a gate initializer reads', async () => {
  const source =
    "import { test } from 'bun:test';\n\nconst hasKettle = true;\nconst skipBoil = (() => !hasKettle)();\n\ntest.skipIf(skipBoil)('it boils', () => {});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `hasKettle`');
  expect(result.stdout).not.toInclude('`skipBoil`');
});

test('it accepts a probe and its derived gate in one declaration', async () => {
  const source =
    "import { test } from 'bun:test';\nimport { probeKettle } from './probe-kettle';\n\n// skipIf takes a boolean and has no in-body skip\nconst hasKettle = await probeKettle(),\n  skipBoil = !hasKettle;\n\ntest.skipIf(skipBoil)('it boils', () => {});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});

test('it names only the non-gate binding of a declaration that holds a gate', async () => {
  const source =
    "import { expect, test } from 'bun:test';\nimport { probeKettle } from './probe-kettle';\n\nconst hasKettle = await probeKettle(),\n  cups = 2;\n\ntest.skipIf(!hasKettle)('it pours', () => {\n  expect(cups).toBe(2);\n});\n";

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `cups`');
  expect(result.stdout).not.toInclude('`hasKettle`');
});

test.each([
  ['an empty object pattern', true, 'const {} = probeKitchen();\n'],
  ['an empty array pattern', true, 'const [] = probeKitchen();\n'],
  [
    'a nested object pattern',
    false,
    "const {\n  kitchen: { hasKettle },\n} = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
  [
    'a nested array pattern',
    false,
    "const [[hasKettle]] = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
  [
    'an unread rest element',
    true,
    "const { hasKettle, ...others } = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
  [
    'a rest element read in skipIf',
    false,
    "const { ...kitchen } = await probeKitchen();\n\ntest.skipIf(!kitchen.hasKettle)('it boils', () => {});\n",
  ],
  [
    'a default value',
    false,
    "const { hasKettle = false } = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
  [
    'a default value that reads a non-gate',
    true,
    "const cups = 2;\nconst { hasKettle = cups > 1 } = await probeKitchen();\n\ntest.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
])('it reports a gate declared with %s: %p', async (_, expected, body) => {
  const source = `import { test } from 'bun:test';\nimport { probeKitchen } from './probe-kitchen';\n\n${body}`;

  const result = await runLintTree({ 'kitchen.test.ts': source }, 'kitchen.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout.includes('setup-test-only')).toBe(expected);
});

test.each([
  [
    'test',
    false,
    "import { test } from 'bun:test';\n",
    "test.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
  ['the global test', false, '', "test.skipIf(!hasKettle)('it boils', () => {});\n"],
  [
    'an aliased test import',
    false,
    "import { test as check } from 'bun:test';\n",
    "check.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
  [
    'a member chain',
    false,
    "import { test } from 'bun:test';\n",
    "test.skipIf(!hasKettle).each([[1]])('it boils %d', () => {});\n",
  ],
  [
    'another object',
    true,
    "import { test } from 'bun:test';\nimport { matrix } from './matrix';\n",
    "test.each(matrix.skipIf(hasKettle))('it boils', () => {});\n",
  ],
  [
    'test.each',
    true,
    "import { test } from 'bun:test';\n",
    "test.each([[hasKettle]])('it boils %p', () => {});\n",
  ],
  [
    'a test name that an alias replaced',
    true,
    "import { test as check } from 'bun:test';\n",
    "test.skipIf(!hasKettle)('it boils', () => {});\n",
  ],
])('it reports a gate whose skipIf receiver is %s: %p', async (_, expected, imports, call) => {
  const source = `${imports}import { probeKettle } from './probe-kettle';\n\nconst hasKettle = await probeKettle();\n\n${call}`;

  const result = await runLintTree({ 'kettle.test.ts': source }, 'kettle.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout.includes('setup-test-only')).toBe(expected);
});

test('it flags a module-level const that nothing reads', async () => {
  const source =
    "import { test } from 'bun:test';\n\nconst cups = 2;\n\ntest('it pours', () => {});\n";

  const result = await runLintTree({ 'pot.test.ts': source }, 'pot.test.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('Remove the module-level `cups`');
});

test('it accepts module-level declarations in a file that is not a test', async () => {
  const source = 'const cups = 2;\n\nexport function readCups() {\n  return cups;\n}\n';

  const result = await runLintTree({ 'pot.ts': source }, 'pot.ts', {
    'zgeoff/setup-test-only': 'error',
  });

  expect(result.stdout).not.toInclude('setup-test-only');
});
