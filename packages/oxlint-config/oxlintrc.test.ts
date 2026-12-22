import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import type { FileTree } from './src/test-utils/create-lint-tree.ts';
import { runOxlintReports } from './src/test-utils/run-oxlint-reports.ts';
import { runOxlint } from './src/test-utils/run-oxlint.ts';

function setupTest() {
  const configPath = join(import.meta.dir, 'oxlintrc.json');

  return {
    configPath,
    lint: async (files: FileTree) => {
      const directory = await createLintTree(files, {});

      return runOxlintReports(directory, ['-c', configPath]);
    },
  };
}

test('it reports max-lines for a 501-line file, but not for a test or a mod check', async () => {
  const ctx = setupTest();
  const items = '  0,\n'.repeat(499);

  const reports = await ctx.lint({
    'hook.ts': `export const hook = [\n${items}];\n`,
    'view.tsx': `export const view = [\n${items}];\n`,
    'hook.test.ts': `export const hook = [\n${items}];\n`,
    'view.test.tsx': `export const view = [\n${items}];\n`,
    'hook.claude-check.ts': `export const hook = [\n${items}];\n`,
  });

  expect(reports).toStrictEqual({
    'hook.ts': [expect.stringContaining('error eslint(max-lines)')],
    'view.tsx': [expect.stringContaining('error eslint(max-lines)')],
    'hook.test.ts': [expect.stringContaining('error zgeoff(setup-test-only)')],
    'view.test.tsx': [expect.stringContaining('error zgeoff(setup-test-only)')],
    'hook.claude-check.ts': [],
  });
});

test('it reports test helpers, classes, switches, joined declarations, snapshots and house-rule disables', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'pot.test.ts':
      "import { expect, test } from 'bun:test';\n\nconst cups = 2;\n\ntest('it pours', () => {\n  expect(cups).toBe(2);\n});\n",
    'kettle.ts': 'export class Kettle {}\n',
    'kettle.test.ts': 'export class Kettle {}\n',
    'read-tone.ts':
      "export function readTone(tone: 'warm' | 'cool'): number {\n  switch (tone) {\n    case 'warm': {\n      return 1;\n    }\n    default: {\n      return 2;\n    }\n  }\n}\n",
    'width.ts': 'export const width = 3, height = 4;\n',
    'height.ts': 'export const width = 3;\nexport const height = 4;\n',
    'banner.test.ts':
      "import { expect, test } from 'bun:test';\n\ntest('it renders the banner', () => {\n  expect('ready').toMatchSnapshot();\n});\n",
    'label.test.ts':
      "import { expect, test } from 'bun:test';\n\ntest('it renders the banner', () => {\n  expect('ready').toBe('ready');\n});\n",
    '__snapshots__/label.test.ts.snap': '// Bun Snapshot v1\n',
    'pan.ts': '// oxlint-disable-next-line zgeoff/no-class\nexport class Pan {}\n',
    'rows.ts': 'export const rows = sql<number>`select 1`;\n',
  });

  expect(reports).toStrictEqual({
    'pot.test.ts': [expect.stringContaining('error zgeoff(setup-test-only)')],
    'kettle.ts': [
      expect.stringContaining('error typescript(no-extraneous-class)'),
      expect.stringContaining('error zgeoff(no-class)'),
    ],
    'kettle.test.ts': [
      expect.stringContaining('error typescript(no-extraneous-class)'),
      expect.stringContaining('error zgeoff(no-class)'),
      expect.stringContaining('error zgeoff(setup-test-only)'),
    ],
    'read-tone.ts': [
      expect.stringContaining(
        'error zgeoff(no-switch): Branch with match(...).exhaustive() from ts-pattern',
      ),
    ],
    'width.ts': [expect.stringContaining('error eslint(one-var)')],
    'height.ts': [],
    'banner.test.ts': [
      expect.stringContaining('error zgeoff(no-file-snapshot): Replace `toMatchSnapshot`'),
    ],
    'label.test.ts': [
      expect.stringContaining(
        'error zgeoff(no-file-snapshot): Delete `__snapshots__/label.test.ts.snap`',
      ),
    ],
    'pan.ts': [
      expect.stringContaining('error typescript(no-extraneous-class)'),
      expect.stringContaining('error zgeoff(no-rule-disable)'),
    ],
    'rows.ts': [expect.stringContaining('error zgeoff(no-hidden-cast)')],
  });
});

test('it reports CommonJS and namespace imports, but not a namespace import of zod', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'pot.ts': "export const pot = require('./kettle');\n",
    'cups.ts': 'module.exports = { cups: 2 };\n',
    'separator.ts': "import * as path from 'node:path';\n\nexport const separator = path.sep;\n",
    'name.ts': "import * as z from 'zod';\n\nexport const name = z.string();\n",
    'mini-name.ts': "import * as mini from 'zod/mini';\n\nexport const miniName = mini.string();\n",
  });

  expect(reports).toStrictEqual({
    'pot.ts': [
      expect.stringContaining('error import(no-commonjs)'),
      expect.stringContaining('error zgeoff(no-require)'),
    ],
    'cups.ts': [
      expect.stringContaining('error import(no-commonjs)'),
      expect.stringContaining('error import(no-commonjs)'),
    ],
    'separator.ts': [expect.stringContaining('error import(no-namespace)')],
    'name.ts': [],
    'mini-name.ts': [],
  });
});

test('it reports a one-letter name wherever a file declares it', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    's.ts': 'export const s = 1;\n',
    'e.ts': 'export const e = 1;\n',
    'read-width.ts': 'export function readWidth(r: number): number {\n  return r;\n}\n',
    'read-label.ts':
      'export function readLabel(): string {\n  try {\n    return String(globalThis);\n  } catch (e) {\n    return String(e);\n  }\n}\n',
    'alias/value.ts':
      'const input = { session: 1 };\nconst { session: s } = input;\n\nexport const value = s;\n',
    'shorthand/value.ts':
      'const input = Object.fromEntries([["s", 1]]);\nconst { s } = input;\n\nexport const value = s;\n',
    'element/value.ts': 'const [s] = [1];\n\nexport const value = s;\n',
    'key/value.ts': 'export const value = { s: 1 };\n',
  });

  expect(reports).toStrictEqual({
    's.ts': [expect.stringContaining('error eslint(id-length)')],
    'e.ts': [expect.stringContaining('error eslint(id-length)')],
    'read-width.ts': [expect.stringContaining('error eslint(id-length)')],
    'read-label.ts': [
      expect.stringContaining('error eslint(id-length)'),
      expect.stringContaining('error unicorn(catch-error-name)'),
    ],
    'alias/value.ts': [
      expect.stringContaining('error eslint(id-length)'),
      expect.stringContaining('error zgeoff(no-pick-destructuring)'),
    ],
    'shorthand/value.ts': [
      expect.stringContaining('error eslint(id-length)'),
      expect.stringContaining('error zgeoff(no-pick-destructuring)'),
    ],
    'element/value.ts': [expect.stringContaining('error eslint(id-length)')],
    'key/value.ts': [expect.stringContaining('error eslint(id-length)')],
  });
});

test('it accepts the short names it keeps, type parameters, placeholders and renamed keys', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'x.ts': 'export const x = 1;\n',
    'y.ts': 'export const y = 1;\n',
    'z.ts': 'export const z = 1;\n',
    '$.ts': 'export const $ = 1;\n',
    '_.ts': 'export const _ = 1;\n',
    'ctx.ts': 'export const ctx = 1;\n',
    'id.ts': 'export const id = 1;\n',
    'db.ts': 'export const db = 1;\n',
    'timeout-ms.ts': 'export const timeoutMs = 1;\n',
    'build-value.ts': 'export function buildValue<T>(value: T): T {\n  return value;\n}\n',
    'kept/value.ts': 'const point = { x: 1 };\nconst { x } = point;\n\nexport const value = x;\n',
    'unread/value.ts': 'const [first, _] = [1, 2];\n\nexport const value = first;\n',
    'renamed/value.ts':
      'const input = Object.fromEntries([["s", 1]]);\nconst { s: session } = input;\n\nexport const value = session;\n',
  });

  expect(reports).toStrictEqual({
    'x.ts': [],
    'y.ts': [],
    'z.ts': [],
    '$.ts': [],
    '_.ts': [],
    'ctx.ts': [],
    'id.ts': [],
    'db.ts': [],
    'timeout-ms.ts': [],
    'build-value.ts': [],
    'kept/value.ts': [expect.stringContaining('error zgeoff(no-pick-destructuring)')],
    'unread/value.ts': [expect.stringContaining('error eslint(no-unused-vars)')],
    'renamed/value.ts': [expect.stringContaining('error zgeoff(no-pick-destructuring)')],
  });
});

test('it names the replacement for each banned abbreviation', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'mgr.ts': 'export const mgr = 1;\n',
    'dir.ts': 'export const dir = 1;\n',
    'tmp.ts': 'export const tmp = 1;\n',
    'proc.ts': 'export const proc = 1;\n',
    'src.ts': 'export const src = 1;\n',
    'dest.ts': 'export const dest = 1;\n',
    'prev.ts': 'export const prev = 1;\n',
    'msg.ts': 'export const msg = 1;\n',
    'ms.ts': 'export const ms = 1;\n',
  });

  expect(reports).toStrictEqual({
    'mgr.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `mgr` to `manager`:'),
    ],
    'dir.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `dir` to `directory`:'),
    ],
    'tmp.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `tmp` to `temporary`:'),
    ],
    'proc.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `proc` to `process`:'),
    ],
    'src.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `src` to `source`:'),
    ],
    'dest.ts': [
      expect.stringContaining(
        'error zgeoff(no-abbreviated-names): Rename `dest` to `destination`:',
      ),
    ],
    'prev.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `prev` to `previous`:'),
    ],
    'msg.ts': [
      expect.stringContaining('error zgeoff(no-abbreviated-names): Rename `msg` to `message`:'),
    ],
    'ms.ts': [
      expect.stringContaining(
        'error zgeoff(no-abbreviated-names): Rename `ms` to a name for the value with `Ms` as its unit suffix, such as `timeoutMs`:',
      ),
    ],
  });
});

test('it reports type assertions and TypeScript suppressions, but not as const or satisfies', async () => {
  const ctx = setupTest();

  const reports = await ctx.lint({
    'expect-error/value.ts':
      '// @ts-expect-error -- the value is a number\nexport const value: string = 1;\n',
    'ignore/value.ts': '// @ts-ignore\nexport const value: string = 1;\n',
    'nocheck/value.ts': '// @ts-nocheck\nexport const value: string = 1;\n',
    'as/size.ts': 'export const size = JSON.parse("1") as number;\n',
    'angle/size.ts': 'export const size = <number>JSON.parse("1");\n',
    'double/size.ts': 'export const size = "1" as unknown as number;\n',
    'as-const/sizes.ts': "export const sizes = ['small', 'large'] as const;\n",
    'satisfies/sizes.ts': "export const sizes = ['small', 'large'] satisfies string[];\n",
  });

  expect(reports).toStrictEqual({
    'expect-error/value.ts': [expect.stringContaining('error typescript(ban-ts-comment)')],
    'ignore/value.ts': [
      expect.stringContaining('error typescript(ban-ts-comment)'),
      expect.stringContaining('error typescript(prefer-ts-expect-error)'),
    ],
    'nocheck/value.ts': [expect.stringContaining('error typescript(ban-ts-comment)')],
    'as/size.ts': [expect.stringContaining('error typescript(consistent-type-assertions)')],
    'angle/size.ts': [expect.stringContaining('error typescript(consistent-type-assertions)')],
    'double/size.ts': [
      expect.stringContaining('error typescript(consistent-type-assertions)'),
      expect.stringContaining('error typescript(consistent-type-assertions)'),
    ],
    'as-const/sizes.ts': [],
    'satisfies/sizes.ts': [],
  });
});

test.each([
  [
    'no option',
    {
      'zgeoff/file-named-for-export': 'error',
      'zgeoff/function-verb': 'error',
      'zgeoff/verb-contract': 'error',
      'zgeoff/no-abbreviated-names': 'error',
      'zgeoff/test-beside-module': 'error',
      'zgeoff/max-test-timeout': 'error',
      'zgeoff/feature-folders': 'error',
      'zgeoff/no-domain-io': 'error',
      'zgeoff/no-unported-call': 'error',
      'zgeoff/no-restricted-words': 'error',
      'zgeoff/import-zones': 'error',
    },
    {
      'src/jsx-runtime.ts': [expect.stringContaining('error zgeoff(file-named-for-export)')],
      'packages/web/src/xml-runtime.ts': [
        expect.stringContaining('error zgeoff(file-named-for-export)'),
      ],
      'src/execute-query.ts': [expect.stringContaining('error zgeoff(function-verb)')],
      'src/build-thing.ts': [expect.stringContaining('error zgeoff(verb-contract)')],
      'src/pot.ts': [expect.stringContaining('error zgeoff(no-abbreviated-names)')],
      'src/session.kvm.test.ts': [expect.stringContaining('error zgeoff(test-beside-module)')],
      'src/session.browser.test.ts': [expect.stringContaining('error zgeoff(max-test-timeout)')],
      'modules/tea/src/brewed-at-ms.ts': [expect.stringContaining('error zgeoff(no-domain-io)')],
      'services/api/src/migrations/brewed-at-ms.ts': [
        expect.stringContaining('error zgeoff(no-unported-call)'),
      ],
      'packages/api/src/apply-a.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/apply-b.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/charge-c.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/charge-d.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/create-e.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/format-f.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/parse-g.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/read-h.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'packages/api/src/send-i.ts': [expect.stringContaining('error zgeoff(feature-folders)')],
      'src/label.ts': [],
      'src/read.ts': [],
      'src/session.ts': [],
    },
  ],
  [
    'an option for every rule that takes one',
    {
      'zgeoff/file-named-for-export': [
        'error',
        { loaderFiles: [{ files: ['**/jsx-runtime.ts'] }], pending: ['packages/web'] },
      ],
      'zgeoff/function-verb': ['error', { exemptNames: ['executeQuery'] }],
      'zgeoff/verb-contract': ['error', { exemptNames: ['buildThing'] }],
      'zgeoff/no-abbreviated-names': [
        'error',
        { allowedKeys: [{ key: 'mgr', module: 'kettle-lib' }] },
      ],
      'zgeoff/test-beside-module': ['error', { lanes: ['kvm'] }],
      'zgeoff/max-test-timeout': ['error', { lanes: { browser: 90_000 } }],
      'zgeoff/feature-folders': ['error', { pending: ['packages/api'] }],
      'zgeoff/no-domain-io': ['error', { allow: ['Date.now'] }],
      'zgeoff/no-unported-call': ['error', { ignore: ['services/api/src/migrations/*.ts'] }],
      'zgeoff/no-restricted-words': ['error', { words: ['sieve'] }],
      'zgeoff/import-zones': [
        'error',
        {
          zones: { core: ['src/**'] },
          modules: [{ name: 'no-fs', modules: ['node:fs'], from: ['core'], allow: [] }],
        },
      ],
    },
    {
      'src/jsx-runtime.ts': [],
      'packages/web/src/xml-runtime.ts': [],
      'src/execute-query.ts': [],
      'src/build-thing.ts': [],
      'src/pot.ts': [],
      'src/session.kvm.test.ts': [],
      'src/session.browser.test.ts': [],
      'modules/tea/src/brewed-at-ms.ts': [],
      'services/api/src/migrations/brewed-at-ms.ts': [],
      'packages/api/src/apply-a.ts': [],
      'packages/api/src/apply-b.ts': [],
      'packages/api/src/charge-c.ts': [],
      'packages/api/src/charge-d.ts': [],
      'packages/api/src/create-e.ts': [],
      'packages/api/src/format-f.ts': [],
      'packages/api/src/parse-g.ts': [],
      'packages/api/src/read-h.ts': [],
      'packages/api/src/send-i.ts': [],
      'src/label.ts': [expect.stringContaining('error zgeoff(no-restricted-words)')],
      'src/read.ts': [expect.stringContaining('error zgeoff(import-zones)')],
      'src/session.ts': [],
    },
  ],
])(
  'it lints a repo that extends the shared config and sets %s in its root rules',
  async (_, rules, expected) => {
    const ctx = setupTest();

    const directory = await createLintTree(
      {
        '.oxlintrc.json': JSON.stringify({ extends: [ctx.configPath], rules }),
        'src/jsx-runtime.ts': 'export function jsx(): number {\n  return 1;\n}\n',
        'src/execute-query.ts': 'export function executeQuery(): void {}\n',
        'src/build-thing.ts':
          'export async function buildThing(): Promise<number> {\n  return await Promise.resolve(1);\n}\n',
        'src/pot.ts':
          "import { createPot } from 'kettle-lib';\n\nexport const pot = createPot({ mgr: 1 });\n",
        'src/session.ts': 'export const session = 1;\n',
        'src/session.kvm.test.ts':
          "import { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
        'src/session.browser.test.ts':
          "import { test } from 'bun:test';\n\ntest('it runs', () => {}, 90_000);\n",
        'src/label.ts': "export const label = 'sieve lid';\n",
        'src/read.ts':
          "import { readFileSync } from 'node:fs';\n\nexport const read = readFileSync('cups.txt');\n",
        'modules/tea/src/brewed-at-ms.ts': 'export const brewedAtMs = Date.now();\n',
        'services/api/src/migrations/brewed-at-ms.ts': 'export const brewedAtMs = Date.now();\n',
        'packages/web/package.json': '{ "name": "web" }',
        'packages/web/src/xml-runtime.ts': 'export function xml(): number {\n  return 1;\n}\n',
        'packages/api/package.json': '{ "name": "api" }',
        'packages/api/src/apply-a.ts': 'export const applyA = 1;\n',
        'packages/api/src/apply-b.ts': 'export const applyB = 1;\n',
        'packages/api/src/charge-c.ts': 'export const chargeC = 1;\n',
        'packages/api/src/charge-d.ts': 'export const chargeD = 1;\n',
        'packages/api/src/create-e.ts': 'export const createE = 1;\n',
        'packages/api/src/format-f.ts': 'export const formatF = 1;\n',
        'packages/api/src/parse-g.ts': 'export const parseG = 1;\n',
        'packages/api/src/read-h.ts': 'export const readH = 1;\n',
        'packages/api/src/send-i.ts': 'export const sendI = 1;\n',
      },
      {},
    );

    const reports = await runOxlintReports(directory, ['-c', '.oxlintrc.json']);

    expect(reports).toStrictEqual(expected);
  },
);

test('it reports a void call, a voided matcher and a floating promise in a repo that extends the shared config', async () => {
  const ctx = setupTest();

  const directory = await createLintTree(
    {
      '.oxlintrc.json': JSON.stringify({ extends: [ctx.configPath] }),
      'tsconfig.json': '{ "compilerOptions": { "strict": true }, "include": ["*"] }\n',
      'brew.ts':
        'export async function brew(): Promise<void> {\n  await Promise.resolve();\n}\n\nvoid brew();\nbrew();\n',
      'brew.test.ts':
        "import { expect, test } from 'bun:test';\nimport { brew } from './brew';\n\ntest('it brews', () => {\n  void expect(brew()).resolves.toBeUndefined();\n  brew();\n  void brew();\n});\n",
    },
    {},
  );

  const run = await runOxlint(['--type-aware', '-c', '.oxlintrc.json', '.'], directory);

  const reports = run.stdout
    .split('\n')
    .filter((line) => /no-void|no-floating-promises/u.test(line));

  expect(reports.toSorted()).toStrictEqual([
    expect.toStartWith('brew.test.ts:5:3: error zgeoff(no-void): Write `await expect(…)…`'),
    expect.toStartWith('brew.test.ts:6:3: error typescript(no-floating-promises)'),
    expect.toStartWith('brew.test.ts:7:3: error zgeoff(no-void): `void` hides'),
    expect.toStartWith('brew.test.ts:7:8: error typescript(no-floating-promises)'),
    expect.toStartWith('brew.ts:5:1: error zgeoff(no-void): `void` hides'),
    expect.toStartWith('brew.ts:5:6: error typescript(no-floating-promises)'),
    expect.toStartWith('brew.ts:6:1: error typescript(no-floating-promises)'),
  ]);
});

test('it accepts a bare call that a query client keeps the errors of, but not its fetchQuery', async () => {
  const ctx = setupTest();

  const directory = await createLintTree(
    {
      '.oxlintrc.json': JSON.stringify({ extends: [ctx.configPath] }),
      'tsconfig.json':
        '{ "compilerOptions": { "strict": true, "module": "esnext", "moduleResolution": "bundler" }, "include": ["*"] }\n',

      // oxlint would lint a node_modules inside the repo, so the package sits in the folder above it
      '../node_modules/@tanstack/query-core/package.json':
        '{ "name": "@tanstack/query-core", "version": "5.0.0", "types": "index.d.ts" }\n',
      '../node_modules/@tanstack/query-core/index.d.ts':
        'export declare class QueryClient {\n  invalidateQueries(): Promise<void>;\n  fetchQuery(): Promise<number>;\n}\n',
      'refresh-cups.ts':
        "import type { QueryClient } from '@tanstack/query-core';\n\nexport function refreshCups(queryClient: QueryClient): void {\n  queryClient.invalidateQueries();\n  queryClient.fetchQuery();\n}\n",
    },
    {},
  );

  const run = await runOxlint(['--type-aware', '-c', '.oxlintrc.json', '.'], directory);

  const reports = run.stdout.split('\n').filter((line) => line.includes('no-floating-promises'));

  expect(reports).toStrictEqual([
    expect.toStartWith('refresh-cups.ts:5:3: error typescript(no-floating-promises)'),
  ]);
});
