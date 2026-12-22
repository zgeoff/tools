import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';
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

test('it reports through oxlint each rule that no other test reports through it', async () => {
  const rules = {
    'zgeoff/no-top-level-arrow': 'error',
    'zgeoff/no-nested-function-declaration': 'error',
    'zgeoff/no-bare-named-exports': 'error',
    'zgeoff/no-inline-param-object-types': 'error',
    'zgeoff/no-ternary-args': 'error',
    'zgeoff/no-await-args': 'error',
    'zgeoff/no-await-in-condition': 'error',
    'zgeoff/no-await-in-logical': 'error',
    'zgeoff/no-then-rejection-handler': 'error',
    'zgeoff/seed-only': 'error',
    'zgeoff/test-beside-seed': 'error',
  };

  const source = [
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
    '  return isHot && (await job);',
    '}',
    '',
  ].join('\n');

  const result = await runOxlintTree(
    {
      'brew.ts': source,
      'src/pour.test.ts': "db.insertInto('kettles').values({ id: 1 });\n",
      'src/test-utils/seed-kettle.ts': 'export function seedKettle(): void {}\n',
    },
    '.',
    rules,
  );

  const reported = new Set(result.stdout.match(/zgeoff\([a-z-]+\)/gu));

  expect(reported).toStrictEqual(
    new Set(Object.keys(rules).map((rule) => `${rule.replace('/', '(')})`)),
  );
});
