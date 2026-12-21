import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { removePath } from '../../../packages/rig/src/browser/remove-path.ts';
import { nodeFileSystem } from './node-file-system.ts';

async function setupTest() {
  const directory = await mkdtemp(join(import.meta.dir, '.test-node-file-system-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it writes a file in folders it creates and reads it back as text and bytes', async () => {
  const ctx = await setupTest();

  const path = join(ctx.directory, 'kettle/spout/water.txt');

  await nodeFileSystem.writeText(path, 'hot\n');
  await nodeFileSystem.appendText(path, 'steam\n');

  const text = await nodeFileSystem.readText(path);
  const bytes = await nodeFileSystem.readBytes(path);

  expect(text).toBe('hot\nsteam\n');
  expect(bytes).toStrictEqual(new TextEncoder().encode('hot\nsteam\n'));
});

test('it lists a folder it created and probes a path before and after its removal', async () => {
  const ctx = await setupTest();

  const folder = join(ctx.directory, 'cups/blue');

  await nodeFileSystem.createDirectory(folder);

  const listed = await nodeFileSystem.readDirectory(join(ctx.directory, 'cups'));
  const before = await nodeFileSystem.probePath(folder);

  await nodeFileSystem.removePath(join(ctx.directory, 'cups'));

  const after = await nodeFileSystem.probePath(folder);

  expect(listed).toStrictEqual(['blue']);
  expect(before).toBeTrue();
  expect(after).toBeFalse();
});

test("it removes a path with rig's removePath", () => {
  expect(nodeFileSystem.removePath).toBe(removePath);
});

test('it reads the path of every file below a folder, and none for a missing folder', async () => {
  const ctx = await setupTest();

  await nodeFileSystem.writeText(join(ctx.directory, 'kettle/spout/water.txt'), 'hot\n');
  await nodeFileSystem.writeText(join(ctx.directory, 'kettle/lid.txt'), 'shut\n');

  const paths = await nodeFileSystem.readFilePaths(join(ctx.directory, 'kettle'));
  const missing = await nodeFileSystem.readFilePaths(join(ctx.directory, 'teapot'));

  expect(paths).toStrictEqual(['lid.txt', 'spout/water.txt']);
  expect(missing).toStrictEqual([]);
});

test('it resolves a path through a folder link to the absolute path of the real folder', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'shelf/kettle'), { recursive: true });
  await symlink('shelf', join(ctx.directory, 'counter'));

  const resolved = await nodeFileSystem.resolveRealPath(join(ctx.directory, 'counter/kettle'));
  const directory = await realpath(ctx.directory);

  expect(resolved).toBe(join(directory, 'shelf/kettle'));
});

test('it rejects a path that does not exist', async () => {
  const ctx = await setupTest();

  await expect(nodeFileSystem.resolveRealPath(join(ctx.directory, 'teapot'))).rejects.toThrow();
});
