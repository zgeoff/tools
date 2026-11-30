import { expect, test } from 'bun:test';
import type { FileTree } from './src/test-utils/create-lint-tree.ts';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';

function setupTest() {
  return {
    lint: (files: FileTree, target: string) =>
      runLintTree(files, target, { 'zgeoff/no-destructured-params': 'error' }),
  };
}

test.each([
  ['a function declaration', 'export function brew({ leaf }) {\n  return leaf;\n}\n', '1:22'],
  [
    'a function expression',
    'export const brew = function ({ leaf }) {\n  return leaf;\n};\n',
    '1:31',
  ],
  ['an arrow function', 'export const brew = ({ leaf }) => leaf;\n', '1:22'],
  ['a destructured default', 'export const brew = ({ leaf } = { leaf: 1 }) => leaf;\n', '1:22'],
  ['a method', 'export const kettle = {\n  brew({ leaf }) {\n    return leaf;\n  },\n};\n', '2:8'],
])('it reports %s once, with the Playwright exception in its message', async (_, source, at) => {
  const ctx = setupTest();

  const result = await ctx.lint({ 'brew.ts': source }, 'brew.ts');

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(
      new RegExp(
        `^brew\\.ts:${at}: error zgeoff\\(no-destructured-params\\): [^\\n]*Only the first parameter of a Playwright test[^\\n]*\\n$`,
        'u',
      ),
    ),
  });
});

test.each([
  [
    'a callback of test',
    "import { test } from '@playwright/test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a function expression callback of test',
    "import { test } from '@playwright/test';\n\ntest('it brews', async function ({ page }) {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of a test imported under another name',
    "import { test as spec } from '@playwright/test';\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of test.only',
    "import { test } from '@playwright/test';\n\ntest.only('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of test.skip',
    "import { test } from '@playwright/test';\n\ntest.skip(({ browserName }) => browserName === 'webkit', 'no webkit');\n",
  ],
  [
    'a callback of test.fixme',
    "import { test } from '@playwright/test';\n\ntest.fixme(({ browserName }) => browserName === 'webkit', 'no webkit');\n",
  ],
  [
    'a callback of test.slow',
    "import { test } from '@playwright/test';\n\ntest.slow(({ browserName }) => browserName === 'webkit', 'slow in webkit');\n",
  ],
  [
    'a callback of test.fail',
    "import { test } from '@playwright/test';\n\ntest.fail(({ browserName }) => browserName === 'webkit', 'broken in webkit');\n",
  ],
  [
    'a callback of test.beforeEach',
    "import { test } from '@playwright/test';\n\ntest.beforeEach(async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of test.afterEach',
    "import { test } from '@playwright/test';\n\ntest.afterEach(async ({ page }) => {\n  await page.close();\n});\n",
  ],
  [
    'a callback of test.beforeAll',
    "import { test } from '@playwright/test';\n\ntest.beforeAll(async ({ browser }) => {\n  await browser.newPage();\n});\n",
  ],
  [
    'a callback of test.afterAll',
    "import { test } from '@playwright/test';\n\ntest.afterAll(async ({ browser }) => {\n  await browser.close();\n});\n",
  ],
  [
    'a callback of test.fail.only',
    "import { test } from '@playwright/test';\n\ntest.fail.only('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of test with details',
    "import { test } from '@playwright/test';\n\ntest('it brews', { tag: '@slow' }, async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of test.skip with a title',
    "import { test } from '@playwright/test';\n\ntest.skip('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of a hook with a title',
    "import { test } from '@playwright/test';\n\ntest.beforeEach('open the page', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback wrapped in satisfies',
    "import { test } from '@playwright/test';\n\ntest('it brews', (async ({ page }) => {\n  await page.goto('/');\n}) satisfies (args: unknown) => Promise<void>);\n",
  ],
  [
    'a fixture of test.extend',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n});\n",
  ],
  [
    'a fixture written as a tuple',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: [\n    async ({ page }, use) => {\n      await use(page);\n    },\n    { auto: true },\n  ],\n});\n",
  ],
  [
    'a fixture in an object wrapped in satisfies',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n} satisfies Record<string, unknown>);\n",
  ],
])('it accepts %s', async (_, source) => {
  const ctx = setupTest();

  const result = await ctx.lint({ 'brew.spec.ts': source }, 'brew.spec.ts');

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.not.stringContaining('no-destructured-params'),
  });
});

test.each([
  ['a relative import', "import { test } from './fixtures';\n\n", 'fixtures.ts'],
  ['an import with a js extension', "import { test } from './fixtures.js';\n\n", 'fixtures.ts'],
  ['an import of a folder index', "import { test } from './fixtures';\n\n", 'fixtures/index.ts'],
])('it accepts a callback of a test from a local module through %s', async (_, header, path) => {
  const ctx = setupTest();

  const fixtures =
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n";

  const spec = `${header}test('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`;

  const result = await ctx.lint({ [path]: fixtures, 'brew.spec.ts': spec }, 'brew.spec.ts');

  expect(result).toStrictEqual({
    exitCode: 0,
    stdout: expect.not.stringContaining('no-destructured-params'),
  });
});

test.each([
  [
    'a test from bun:test',
    "import { test } from 'bun:test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:25',
  ],
  [
    'a test with no import',
    "test('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '1:25',
  ],
  [
    'a type-only import of test',
    "import type { test } from '@playwright/test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:25',
  ],
  [
    'a destructured default in a Playwright callback',
    "import { test } from '@playwright/test';\n\ntest('it brews', async ({ page } = {}) => {\n  await page.goto('/');\n});\n",
    '3:25',
  ],
  [
    'the second parameter of a Playwright callback',
    "import { test } from '@playwright/test';\n\ntest('it brews', async (page, { info }) => {\n  await page.goto(info);\n});\n",
    '3:31',
  ],
  [
    'the second parameter of a Playwright callback whose first is destructured',
    "import { test } from '@playwright/test';\n\ntest('it brews', async ({ page }, { info }) => {\n  await page.goto(info);\n});\n",
    '3:35',
  ],
  [
    'the third parameter of a fixture',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: async ({ page }, use, { info }) => {\n    await use([page, info]);\n  },\n});\n",
    '4:33',
  ],
  [
    'a destructure in a function declared inside a Playwright callback',
    "import { test } from '@playwright/test';\n\ntest('it brews', async (page) => {\n  const pour = ({ cup }) => cup;\n\n  await page.goto(pour({ cup: '/' }));\n});\n",
    '4:17',
  ],
  [
    'a destructure in a function a Playwright callback passes on',
    "import { test } from '@playwright/test';\n\ntest('it brews', async (page) => {\n  await page.goto(String(['/'].map(({ cup }) => cup)));\n});\n",
    '4:37',
  ],
  [
    'a callback of test.beforeEach.only',
    "import { test } from '@playwright/test';\n\ntest.beforeEach.only(async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:29',
  ],
  [
    'a callback of test.slow after a title',
    "import { test } from '@playwright/test';\n\ntest.slow('brew', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:26',
  ],
  [
    'a second callback after the test body',
    "import { test } from '@playwright/test';\n\ntest('it brews', async () => {}, async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:41',
  ],
  [
    'a callback before the test body',
    "import { test } from '@playwright/test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n}, async () => {});\n",
    '3:25',
  ],
  [
    'a second callback after a hook body',
    "import { test } from '@playwright/test';\n\ntest.beforeEach(() => {}, ({ page }) => {\n  page.reload();\n});\n",
    '3:28',
  ],
  [
    'a callback in a tuple whose second element is not an object',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: [({ page }) => page, 0],\n});\n",
    '4:13',
  ],
  [
    'a fixture in a later argument of extend',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({}, {\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n});\n",
    '4:18',
  ],
  [
    'a fixture in a tuple of one element',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: [async ({ page }, use) => {\n    await use(page);\n  }],\n});\n",
    '4:19',
  ],
  [
    'a fixture written as a setter',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  set kettle({ page }) {\n    page.reload();\n  },\n});\n",
    '4:14',
  ],
  [
    'a rest element in a Playwright callback',
    "import { test } from '@playwright/test';\n\ntest('it brews', async ({ ...fixtures }) => {\n  await fixtures.page.goto('/');\n});\n",
    '3:25',
  ],
  [
    'a fixture of an extend chained on another extend',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({}).extend({\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n});\n",
    '4:18',
  ],
  [
    'a callback of a test with a type annotation',
    "import { test as base } from '@playwright/test';\n\nconst spec: typeof base = base.extend({});\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '5:25',
  ],
  [
    'a callback of a test built by extend in the same file',
    "import { test as base } from '@playwright/test';\n\nconst spec = base.extend({});\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '5:25',
  ],
  [
    'a callback of test.step',
    "import { test } from '@playwright/test';\n\ntest.step('pour', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:26',
  ],
  [
    'a callback of test.describe',
    "import { test } from '@playwright/test';\n\ntest.describe('brewing', ({ browserName }) => {\n  test.skip(browserName === 'webkit');\n});\n",
    '3:27',
  ],
  [
    'a callback of test.describe.serial',
    "import { test } from '@playwright/test';\n\ntest.describe.serial('brewing', ({ browserName }) => {\n  test.skip(browserName === 'webkit');\n});\n",
    '3:34',
  ],
  [
    'a callback of test.describe.parallel',
    "import { test } from '@playwright/test';\n\ntest.describe.parallel('brewing', ({ browserName }) => {\n  test.skip(browserName === 'webkit');\n});\n",
    '3:36',
  ],
  [
    'a callback of a computed member of test',
    "import { test } from '@playwright/test';\n\ntest['only']('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:33',
  ],
  [
    'a callback of test.extend itself',
    "import { test } from '@playwright/test';\n\ntest.extend(({ page }) => page);\n",
    '3:14',
  ],
  [
    'a callback of a test parameter that shadows the import',
    "import { test } from '@playwright/test';\ntest.slow();\n\nexport function run(test) {\n  test('it brews', async ({ page }) => {\n    await page.goto('/');\n  });\n}\n",
    '5:27',
  ],
  [
    'a callback of a let that was reassigned',
    "import { test as base } from '@playwright/test';\nimport { other } from 'bun:test';\n\nlet spec = base.extend({});\n\nspec = other;\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '7:25',
  ],
  [
    'a callback of a name destructured from an extend',
    "import { test as base } from '@playwright/test';\n\nconst { spec } = base.extend({});\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '5:25',
  ],
  [
    'a callback of a const that reads extend with no call',
    "import { test as base } from '@playwright/test';\n\nconst spec = base.extend;\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '5:25',
  ],
  [
    'a callback of a const that extends itself',
    "const spec = spec.extend({});\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
    '3:25',
  ],
])('it reports %s', async (_, source, at) => {
  const ctx = setupTest();

  const result = await ctx.lint({ 'brew.spec.ts': source }, 'brew.spec.ts');

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(
      new RegExp(
        `^(?:[^\\n]*: warning [^\\n]*\\n)*brew\\.spec\\.ts:${at}: error zgeoff\\(no-destructured-params\\): [^\\n]*\\n$`,
        'u',
      ),
    ),
  });
});

test.each([
  [
    'a module that extends nothing',
    "import { test } from '@playwright/test';\n\nexport { test };\n",
  ],
  [
    'a module that extends a test from bun:test',
    "import { test as base } from 'bun:test';\n\nexport const test = base.extend({});\n",
  ],
  [
    'a module that builds a test with no extend',
    'export function test(name: string, run: () => void) {\n  run();\n}\n',
  ],
  [
    'a module that extends a test it does not export',
    "import { test as base } from '@playwright/test';\n\nexport const spec = base.extend({});\n",
  ],
])('it reports a callback of a test from a local module that is %s', async (_, fixtures) => {
  const ctx = setupTest();

  const spec =
    "import { test } from './fixtures';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n";

  const result = await ctx.lint({ 'fixtures.ts': fixtures, 'brew.spec.ts': spec }, 'brew.spec.ts');

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(
      /^brew\.spec\.ts:3:25: error zgeoff\(no-destructured-params\): [^\n]*\n$/u,
    ),
  });
});

test('it reports a callback of a test from a local module that does not exist', async () => {
  const ctx = setupTest();

  const spec =
    "import { test } from './fixtures';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n";

  const result = await ctx.lint({ 'brew.spec.ts': spec }, 'brew.spec.ts');

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(
      /^brew\.spec\.ts:3:25: error zgeoff\(no-destructured-params\): [^\n]*\n$/u,
    ),
  });
});

test('it reports a callback of a test from a relative import whose path is too long', async () => {
  const ctx = setupTest();
  const spec = `import { test } from './${'a'.repeat(5000)}';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`;

  const result = await ctx.lint({ 'brew.spec.ts': spec }, 'brew.spec.ts');

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringMatching(
      /^brew\.spec\.ts:3:25: error zgeoff\(no-destructured-params\): [^\n]*\n$/u,
    ),
  });
});
