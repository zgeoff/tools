import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import plugin from './plugin.js';
import { createLintTree } from './src/test-utils/create-lint-tree.ts';
import { runOxlintReports } from './src/test-utils/run-oxlint-reports.ts';
import { runOxlintTree } from './src/test-utils/run-oxlint-tree.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('oxlint-config-pack-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it loads the plugin from the packed package', async () => {
  const ctx = await setupTest();

  const tarball = await $`bun pm pack --destination ${ctx.directory} --quiet`
    .cwd(import.meta.dir)
    .text();

  await $`tar -xzf ${tarball.trim()}`.cwd(ctx.directory);

  await symlink(
    join(import.meta.dir, 'node_modules'),
    join(ctx.directory, 'package', 'node_modules'),
  );

  await expect(import(join(ctx.directory, 'package', 'plugin.js'))).resolves.toBeObject();
});

test('it reports every rule of the plugin through oxlint', async () => {
  const directory = await createLintTree(
    {
      'brew.ts': [
        'export const pour = () => 1;',
        'export function brew() {',
        '  function steep() {}',
        '  steep();',
        '}',
        'const leaf = 1;',
        'export { leaf };',
        'export function boil(kettle: { cups: number }) {',
        '  return kettle;',
        '}',
        'export async function serve(job: Promise<number>, isHot: boolean) {',
        '  boil(isHot ? 1 : 2);',
        '  boil(await job);',
        '  if (await job) {',
        '    brew();',
        '  }',
        '  job.then(brew, brew);',
        '  void job;',
        '  return isHot && (await job);',
        '}',
        '',
      ].join('\n'),
      'steep.ts': [
        '/** Steeps. */',
        "import { readFile } from 'node:fs';",
        '// one',
        '// two',
        '// three',
        '// four',
        'export class Pot {}',
        'export const rows = sql<number>`select 1`;',
        "export const lid = require('./lid');",
        '// oxlint-disable-next-line zgeoff/no-switch',
        "export const mgr = 'sieve';",
        'const { size } = lid;',
        'switch (size) {',
        '  default:',
        '}',
        'export function pick({ leaf }) {',
        '  return leaf;',
        '}',
        'export function fetchCup(cup: string): string;',
        'export function fetchCup(cup: unknown): unknown {',
        '  return cup;',
        '}',
        'export async function buildCup() {}',
        '',
      ].join('\n'),
      'pour-tea.ts':
        'function warmPot() {}\n\nexport function pourTea() {\n  return warmPot();\n}\n',
      'boil.bench.ts': 'export default 1;\n',
      'src/pour.test.ts': [
        "import { describe, expect, test } from 'bun:test';",
        "db.insertInto('kettles').values({ id: 1 });",
        "describe('kettle', () => {});",
        "test('it pours', async () => {",
        '  await Bun.sleep(50);',
        '  expect(1).toMatchSnapshot();',
        '}, 20_000);',
        '',
      ].join('\n'),
      'src/test-utils/seed-kettle.ts': 'export function seedKettle(): void {}\n',
      'src/test-utils/wait-for.ts': 'export function waitFor() {}\n',
      'modules/tea/src/now.ts': 'export const now = Date.now();\n',
      'services/api/src/now.ts': 'export const now = Date.now();\n',
      'packages/api/package.json': '{ "name": "api" }',
      'packages/api/src/apply-a.ts': 'export {};\n',
      'packages/api/src/apply-b.ts': 'export {};\n',
      'packages/api/src/charge-c.ts': 'export {};\n',
      'packages/api/src/charge-d.ts': 'export {};\n',
      'packages/api/src/create-e.ts': 'export {};\n',
      'packages/api/src/format-f.ts': 'export {};\n',
      'packages/api/src/parse-g.ts': 'export {};\n',
      'packages/api/src/read-h.ts': 'export {};\n',
      'packages/api/src/send-i.ts': 'export {};\n',
      '.gitignore': 'node_modules\n',
      'node_modules/@zgeoff/testing/package.json':
        '{ "name": "@zgeoff/testing", "exports": { ".": "./src/index.ts" } }',
      'node_modules/@zgeoff/testing/src/index.ts': 'export function waitFor() {}\n',
    },
    {
      ...Object.fromEntries(Object.keys(plugin.rules).map((rule) => [`zgeoff/${rule}`, 'error'])),
      'zgeoff/no-restricted-words': ['error', { words: ['sieve'] }],
      'no-unused-vars': 'off',
      'zgeoff/import-zones': [
        'error',
        {
          zones: { all: ['**'], tea: ['modules/**'] },
          extensions: ['.ts'],
          conditions: ['bun'],
          workspaces: ['packages/*'],
          edges: [
            {
              name: 'tea-alone',
              from: ['tea'],
              ignore: ['**/*.test.ts'],
              reason: 'tea stands alone',
              to: ['all'],
              allow: ['tea'],
              allowTypeOnly: ['**/types.ts'],
              allowWithin: 'modules/*',
            },
          ],
          modules: [
            {
              name: 'no-fs',
              modules: ['node:fs'],
              from: ['all'],
              allow: [],
              allowTypeOnly: true,
            },
          ],
          globals: [{ name: 'no-fetch', globals: ['fetch'], from: ['tea'], allow: ['tea'] }],
          unzoned: [{ name: 'zoned', from: ['tea'], zones: ['tea'] }],
          unresolved: [{ name: 'unresolved', from: ['tea'] }],
          selfImports: [{ name: 'self', from: ['tea'] }],
        },
      ],
    },
  );

  const reports = await runOxlintReports(directory, ['-c', '.oxlintrc.json']);

  // oxlint gives a rule that throws no code
  const crashed = Object.entries(reports).filter(([, found]) =>
    found.some((report) => !report.startsWith('error zgeoff(')),
  );

  const reported = Object.values(reports)
    .flat()
    .map((report) => report.slice(0, report.indexOf(')') + 1));

  expect(crashed).toStrictEqual([]);

  expect([...new Set(reported)].toSorted()).toStrictEqual(
    Object.keys(plugin.rules)
      .map((rule) => `error zgeoff(${rule})`)
      .toSorted(),
  );
});

test('it honours a disable comment with a reason, for a whole file and for the next line', async () => {
  const directory = await createLintTree(
    {
      'src/kettle.ts': 'export const kettle = 1;\n',
      'src/dialect.ts': 'export const dialect = 1;\n',
      'src/pour.ts': 'export const pour = 1;\n',
      'src/banner.ts': 'export const banner = 1;\n',
      'src/kettle.test.ts':
        "import { test } from 'bun:test';\n\n// oxlint-disable-next-line zgeoff/max-test-timeout -- 48 s on CI, OPS-212\ntest('it brews', { timeout: 60_000 }, () => {});\n",
      'src/configs.test.ts':
        "// oxlint-disable zgeoff/test-beside-module -- tests two configs at once\nimport { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'src/dialect.test.ts':
        "// oxlint-disable zgeoff/seed-only -- tests the dialect, whose product is SQL\ntest('it compiles an insert', () => {\n  db.run('INSERT INTO kettles (id) VALUES (1)');\n});\n",
      'src/pour.test.ts':
        "test('it rewinds the ledger', () => {\n  db.run(\n    // oxlint-disable-next-line zgeoff/seed-only -- a migration test rewinds the ledger\n    \"DELETE FROM kettle_ledger WHERE name = '002_add_lid'\",\n  );\n});\n",
      'src/banner.test.ts':
        "// oxlint-disable zgeoff/no-file-snapshot -- migrates the legacy golden files\nimport { test } from 'bun:test';\n\ntest('it runs', () => {});\n",
      'src/__snapshots__/banner.test.ts.snap': '// Bun Snapshot v1\n',
      'src/test-utils/seed-kettle.ts':
        '// oxlint-disable zgeoff/test-beside-seed -- the seed of a removed table, kept for one release\nexport function seedKettle(): void {}\n',
      'src/read-config.ts':
        "// oxlint-disable-next-line zgeoff/import-zones -- GEO-1 moves run into src/\nimport { run } from '../scripts/run';\n\nrun();\n",
      'scripts/run.ts': 'export function run(): void {}\n',
    },
    {
      'zgeoff/max-test-timeout': 'error',
      'zgeoff/test-beside-module': 'error',
      'zgeoff/seed-only': 'error',
      'zgeoff/no-file-snapshot': 'error',
      'zgeoff/test-beside-seed': 'error',
      'zgeoff/import-zones': [
        'error',
        {
          zones: { core: ['src/**'], tooling: ['scripts/**'] },
          edges: [{ name: 'core-no-tooling', from: ['core'], to: ['tooling'] }],
        },
      ],
    },
  );

  // the flag reports a comment that disables nothing, so an empty list proves the comment took effect
  const reports = await runOxlintReports(directory, [
    '-c',
    '.oxlintrc.json',
    '--report-unused-disable-directives-severity',
    'error',
  ]);

  expect(reports).toStrictEqual({
    'src/kettle.ts': [],
    'src/dialect.ts': [],
    'src/pour.ts': [],
    'src/banner.ts': [],
    'src/kettle.test.ts': [],
    'src/configs.test.ts': [],
    'src/dialect.test.ts': [],
    'src/pour.test.ts': [],
    'src/banner.test.ts': [],
    'src/test-utils/seed-kettle.ts': [],
    'src/read-config.ts': [],
    'scripts/run.ts': [],
  });
});

test('it refuses an option that the schema of a rule does not name', async () => {
  const result = await runOxlintTree({ 'brew.ts': 'export const brew = 1;\n' }, 'brew.ts', {
    'zgeoff/no-unported-call': ['error', { ignored: ['brew.ts'] }],
  });

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: expect.stringContaining("Options validation failed for rule 'zgeoff/no-unported-call'"),
  });
});
