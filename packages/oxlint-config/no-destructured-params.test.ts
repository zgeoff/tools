import { expect, test } from 'bun:test';
import { runLintTree } from './src/test-utils/run-lint-tree.ts';

test.each([
  ['a function declaration', 'export function brew({ leaf }) {\n  return leaf;\n}\n'],
  ['a function expression', 'export const brew = function ({ leaf }) {\n  return leaf;\n};\n'],
  ['an arrow function', 'export const brew = ({ leaf }) => leaf;\n'],
  ['a destructured default', 'export const brew = ({ leaf } = { leaf: 1 }) => leaf;\n'],
  ['a method', 'export const kettle = {\n  brew({ leaf }) {\n    return leaf;\n  },\n};\n'],
])('it reports %s', async (_, source) => {
  const result = await runLintTree({ 'brew.ts': source }, 'brew.ts', {
    'zgeoff/no-destructured-params': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-destructured-params)');
  expect(result.stdout).toInclude('Only the first parameter of a Playwright test');
});

test.each([
  [
    'a callback of test',
    `import { test } from '@playwright/test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test with a destructured default',
    `import { test } from '@playwright/test';\n\ntest('it brews', async ({ page } = {}) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a function expression callback of test',
    `import { test } from '@playwright/test';\n\ntest('it brews', async function ({ page }) {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of a test imported under another name',
    "import { test as spec } from '@playwright/test';\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a callback of test.only',
    `import { test } from '@playwright/test';\n\ntest.only('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test.skip',
    `import { test } from '@playwright/test';\n\ntest.skip('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test.fixme',
    `import { test } from '@playwright/test';\n\ntest.fixme('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test.slow',
    `import { test } from '@playwright/test';\n\ntest.slow(({ browserName }) => browserName === 'webkit');\n`,
  ],
  [
    'a callback of test.fail',
    `import { test } from '@playwright/test';\n\ntest.fail(({ browserName }) => browserName === 'webkit');\n`,
  ],
  [
    'a callback of test.step',
    `import { test } from '@playwright/test';\n\ntest.step('pour', async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test.describe',
    `import { test } from '@playwright/test';\n\ntest.describe('brewing', ({ browserName }) => {\n  test.skip(browserName === 'webkit');\n});\n`,
  ],
  [
    'a callback of test.describe.serial',
    `import { test } from '@playwright/test';\n\ntest.describe.serial('brewing', ({ browserName }) => {\n  test.skip(browserName === 'webkit');\n});\n`,
  ],
  [
    'a callback of test.beforeEach',
    `import { test } from '@playwright/test';\n\ntest.beforeEach(async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test.afterEach',
    `import { test } from '@playwright/test';\n\ntest.afterEach(async ({ page }) => {\n  await page.close();\n});\n`,
  ],
  [
    'a callback of test.beforeAll',
    `import { test } from '@playwright/test';\n\ntest.beforeAll(async ({ browser }) => {\n  await browser.newPage();\n});\n`,
  ],
  [
    'a callback of test.afterAll',
    `import { test } from '@playwright/test';\n\ntest.afterAll(async ({ browser }) => {\n  await browser.close();\n});\n`,
  ],
  [
    'a fixture of test.extend',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n});\n",
  ],
  [
    'a fixture of test.extend written as a tuple',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: [\n    async ({ page }, use) => {\n      await use(page);\n    },\n    { auto: true },\n  ],\n});\n",
  ],
  [
    'a fixture of an extend chained on another extend',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({}).extend({\n  kettle: async ({ page }, use) => {\n    await use(page);\n  },\n});\n",
  ],
  [
    'a callback of a test built by extend in the same file',
    "import { test as base } from '@playwright/test';\n\nconst spec = base.extend({});\n\nspec('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
])('it accepts %s', async (_, source) => {
  const result = await runLintTree({ 'brew.spec.ts': source }, 'brew.spec.ts', {
    'zgeoff/no-destructured-params': 'error',
  });

  expect(result.stdout).not.toInclude('no-destructured-params');
  expect(result.exitCode).toBe(0);
});

test.each([
  [
    'a relative import',
    "import { test } from './fixtures';\n\n",
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    'fixtures.ts',
  ],
  [
    'an import with a js extension',
    "import { test } from './fixtures.js';\n\n",
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    'fixtures.ts',
  ],
  [
    'an import of a folder index',
    "import { test } from './fixtures';\n\n",
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    'fixtures/index.ts',
  ],
  [
    'a module that lists its export apart',
    "import { test } from './fixtures';\n\n",
    "import { test as base } from '@playwright/test';\n\nconst test = base.extend({});\n\nexport { test };\n",
    'fixtures.ts',
  ],
])(
  'it accepts a callback of a test from a local module through %s',
  async (_, header, fixtures, path) => {
    const result = await runLintTree(
      {
        [path]: fixtures,
        'brew.spec.ts': `${header}test('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
      },
      'brew.spec.ts',
      { 'zgeoff/no-destructured-params': 'error' },
    );

    expect(result.stdout).not.toInclude('no-destructured-params');
    expect(result.exitCode).toBe(0);
  },
);

test.each([
  [
    'a test from bun:test',
    "import { test } from 'bun:test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'a test with no import',
    "test('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
  [
    'the second parameter of a Playwright callback',
    `import { test } from '@playwright/test';\n\ntest('it brews', async (page, { info }) => {\n  await page.goto(info);\n});\n`,
  ],
  [
    'the second parameter of a fixture',
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({\n  kettle: async ({ page }, use, { info }) => {\n    await use(page);\n  },\n});\n",
  ],
  [
    'a destructure in the body function of a callback',
    `import { test } from '@playwright/test';\n\ntest('it brews', async ({ page }) => {\n  const pour = ({ cup }) => cup;\n\n  await page.goto(pour({ cup: '/' }));\n});\n`,
  ],
  [
    'a destructure in a function that a test calls',
    `import { test } from '@playwright/test';\n\ntest('it brews', async (page) => {\n  await page.goto(String(['/'].map(({ cup }) => cup)));\n});\n`,
  ],
  [
    'a callback of a computed member of test',
    `import { test } from '@playwright/test';\n\ntest['only']('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
  ],
  [
    'a callback of test.extend itself',
    `import { test } from '@playwright/test';\n\ntest.extend(({ page }) => page);\n`,
  ],
  [
    'a type-only import of test',
    "import type { test } from '@playwright/test';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n",
  ],
])('it reports %s', async (_, source) => {
  const result = await runLintTree({ 'brew.spec.ts': source }, 'brew.spec.ts', {
    'zgeoff/no-destructured-params': 'error',
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-destructured-params)');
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
  [
    'a module that extends a test of another name',
    "import { test as base } from '@playwright/test';\n\nconst other = { extend() {} };\n\nexport const test = other.extend({});\n",
  ],
])('it reports a callback of a test from a local module that is %s', async (_, fixtures) => {
  const result = await runLintTree(
    {
      'fixtures.ts': fixtures,
      'brew.spec.ts': `import { test } from './fixtures';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
    },
    'brew.spec.ts',
    { 'zgeoff/no-destructured-params': 'error' },
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toInclude('zgeoff(no-destructured-params)');
});

test('it reports a callback of a test from a local module that does not exist', async () => {
  const result = await runLintTree(
    {
      'brew.spec.ts': `import { test } from './fixtures';\n\ntest('it brews', async ({ page }) => {\n  await page.goto('/');\n});\n`,
    },
    'brew.spec.ts',
    { 'zgeoff/no-destructured-params': 'error' },
  );

  expect(result.exitCode).toBe(1);
});
