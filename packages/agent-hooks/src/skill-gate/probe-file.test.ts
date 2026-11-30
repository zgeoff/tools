import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probeFile } from './probe-file.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), 'probe-file-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it finds a file through a symlink', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'map.md'), '# Map\n');
  await symlink(join(ctx.directory, 'map.md'), join(ctx.directory, 'link.md'));

  const exists = await probeFile(join(ctx.directory, 'link.md'));

  expect(exists).toBeTrue();
});

test('it finds no file behind a dangling symlink', async () => {
  const ctx = await setupTest();

  await symlink(join(ctx.directory, 'gone.md'), join(ctx.directory, 'link.md'));

  const exists = await probeFile(join(ctx.directory, 'link.md'));

  expect(exists).toBeFalse();
});

test('it finds no file the session cannot read', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'locked.md'), '# Locked\n', { mode: 0o000 });

  const exists = await probeFile(join(ctx.directory, 'locked.md'));

  expect(exists).toBeFalse();
});

test('it finds no file at a folder', async () => {
  const ctx = await setupTest();
  const exists = await probeFile(ctx.directory);

  expect(exists).toBeFalse();
});
