import { expect, test } from 'bun:test';
import { symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import probePlaywrightTestExport from './probe-playwright-test-export.js';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import type { FileTree } from './src/test-utils/create-lint-tree.ts';

function setupTest() {
  return {
    createTree: (files: FileTree) => createLintTree(files, {}),
    probe: (directory: string, specifier: string): boolean => {
      const found: unknown = probePlaywrightTestExport(join(directory, 'brew.spec.ts'), specifier);

      return found === true;
    },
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
  [
    'an extend call that holds another value',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({}) && other;\n",
    },
    './fixtures',
    false,
  ],
  [
    'a fake export inside a template string',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = other;\n\nexport const text = `\nexport const test = base.extend({});\n`;\n",
    },
    './fixtures',
    false,
  ],
  [
    'an indented top-level export',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\n  export const test = base.extend({});\n",
    },
    './fixtures',
    true,
  ],
  [
    'an export after a brace in a regular expression',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nconst pattern = /\\{/u;\n\nexport const test = base.extend({});\n",
    },
    './fixtures',
    true,
  ],
  [
    'an extend call whose type arguments hold a function type',
    {
      'fixtures.ts':
        "import { test as base } from '@playwright/test';\n\nexport const test = base.extend<{ kettle: () => string }>({});\n",
    },
    './fixtures',
    true,
  ],
  ['a missing module', { 'other.ts': 'export const test = 1;\n' }, './fixtures', false],
])('it answers for %s', async (_, files, specifier, expected) => {
  const ctx = setupTest();

  const directory = await ctx.createTree(files);

  expect(ctx.probe(directory, specifier)).toBe(expected);
});

test('it answers false for a path too long for the file system', async () => {
  const ctx = setupTest();

  const directory = await ctx.createTree({});

  expect(ctx.probe(directory, `./${'a'.repeat(5000)}`)).toBeFalse();
});

test('it answers false for a module past the size limit', async () => {
  const ctx = setupTest();

  const directory = await ctx.createTree({
    'fixtures.ts': `import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n// ${'a'.repeat(1_048_576)}\n`,
  });

  expect(ctx.probe(directory, './fixtures')).toBeFalse();
});

test('it answers false for a module that is a symlink', async () => {
  const ctx = setupTest();

  const directory = await ctx.createTree({
    'real.ts':
      "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
  });

  await symlink(join(directory, 'real.ts'), join(directory, 'fixtures.ts'));

  expect(ctx.probe(directory, './fixtures')).toBeFalse();
});

test('it answers false for a module reached through a symlinked folder that leaves the checkout', async () => {
  const ctx = setupTest();

  const outside = await ctx.createTree({
    'fixtures.ts':
      "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
  });

  const directory = await ctx.createTree({ '.git': '' });

  await symlink(outside, join(directory, 'shared'));

  expect(ctx.probe(directory, './shared/fixtures')).toBeFalse();
});

test('it answers from the cache while the modification time stays', async () => {
  const ctx = setupTest();

  const directory = await ctx.createTree({
    'fixtures.ts':
      "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
  });

  const file = join(directory, 'fixtures.ts');

  await utimes(file, new Date(1_700_000_000_000), new Date(1_700_000_000_000));

  const before = ctx.probe(directory, './fixtures');

  await writeFile(file, 'export const test = 1;\n');
  await utimes(file, new Date(1_700_000_000_000), new Date(1_700_000_000_000));

  expect({ before, after: ctx.probe(directory, './fixtures') }).toStrictEqual({
    before: true,
    after: true,
  });
});

test('it answers again after the modification time changes', async () => {
  const ctx = setupTest();

  const directory = await ctx.createTree({ 'fixtures.ts': 'export const test = 1;\n' });

  const file = join(directory, 'fixtures.ts');

  await utimes(file, new Date(1_700_000_000_000), new Date(1_700_000_000_000));

  const before = ctx.probe(directory, './fixtures');

  await writeFile(
    file,
    "import { test as base } from '@playwright/test';\n\nexport const test = base.extend({});\n",
  );

  await utimes(file, new Date(1_700_000_060_000), new Date(1_700_000_060_000));

  expect({ before, after: ctx.probe(directory, './fixtures') }).toStrictEqual({
    before: false,
    after: true,
  });
});
