import { expect, test } from 'bun:test';
import { utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import probePlaywrightTestExport from './probe-playwright-test-export.js';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import type { FileTree } from './src/test-utils/create-lint-tree.ts';

async function setupTest(files: FileTree) {
  const directory = await createLintTree(files, {});

  const spec = join(directory, 'brew.spec.ts');

  return {
    directory,
    probe: (specifier: string) => probePlaywrightTestExport(spec, specifier),
  };
}

test.each([
  [
    'a const with a type annotation',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test: typeof base = base.extend({});\n",
    },
    './fixtures',
    true,
  ],
  [
    'a const with a generic extend',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend<{ kettle: string }>({});\n",
    },
    './fixtures',
    true,
  ],
  [
    'a test exported under its name from a list',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nconst test = base.extend({});\n\nexport { test };\n",
    },
    './fixtures',
    true,
  ],
  [
    'a test exported under the name test from another name',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nconst spec = base.extend({});\n\nexport { spec as test };\n",
    },
    './fixtures',
    true,
  ],
  [
    'a js specifier backed by a ts file',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    },
    './fixtures.js',
    true,
  ],
  [
    'a jsx specifier backed by a tsx file',
    {
      'fixtures.tsx':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    },
    './fixtures.jsx',
    true,
  ],
  [
    'a cjs specifier backed by a cts file',
    {
      'fixtures.cts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    },
    './fixtures.cjs',
    true,
  ],
  [
    'a mjs specifier backed by a mts file',
    {
      'fixtures.mts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    },
    './fixtures.mjs',
    true,
  ],
  [
    'a mjs specifier with only a ts file',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
    },
    './fixtures.mjs',
    false,
  ],
  [
    'a nested extended test beside an unrelated exported test',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\nimport { test as other } from 'bun:test';\n\nfunction build() {\n  const test = base.extend({});\n\n  return test;\n}\n\nexport { other as test };\n",
    },
    './fixtures',
    false,
  ],
  [
    'a nested extended test beside a test re-exported from another module',
    {
      'fixtures.ts':
        "import { test } from './other';\n\nfunction build() {\nconst test = base.extend({});\n\n  return test;\n}\n\nexport { test };\n",
    },
    './fixtures',
    false,
  ],
  [
    'an extend that is read and not called',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend;\n",
    },
    './fixtures',
    false,
  ],
  [
    'a let that may be reassigned',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport let test = base.extend({});\n",
    },
    './fixtures',
    false,
  ],
  [
    'a type export of test',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nconst test = base.extend({});\n\nexport type { test };\n",
    },
    './fixtures',
    false,
  ],
  [
    'a re-export of test from another module',
    { 'fixtures.ts': "export { test } from './other';\n" },
    './fixtures',
    false,
  ],
  [
    'a test extended in a comment',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\n// export const test = base.extend({});\nexport const test = 1;\n",
    },
    './fixtures',
    false,
  ],
  ['a missing module', { 'other.ts': 'export const test = 1;\n' }, './fixtures', false],
])('it answers for %s', async (_, files, specifier, expected) => {
  const ctx = await setupTest(files);

  expect(ctx.probe(specifier)).toBe(expected);
});

test('it answers false for a path too long for the file system', async () => {
  const ctx = await setupTest({});

  expect(ctx.probe(`./${'a'.repeat(5000)}`)).toBeFalse();
});

test('it answers again after the module changes', async () => {
  const ctx = await setupTest({ 'fixtures.ts': 'export const test = 1;\n' });

  const file = join(ctx.directory, 'fixtures.ts');
  const before = ctx.probe('./fixtures');

  await writeFile(
    file,
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
  );

  await utimes(file, new Date(Date.now() + 60_000), new Date(Date.now() + 60_000));

  expect({ before, after: ctx.probe('./fixtures') }).toStrictEqual({ before: false, after: true });
});
