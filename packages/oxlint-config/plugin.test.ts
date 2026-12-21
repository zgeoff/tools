import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { $ } from 'bun';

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
