import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readChexConfig } from './read-chex-config.ts';

async function setupTest() {
  const root = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-chex-config-')));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  return { root };
}

test('it reads the default export of chex.config.ts', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.root, 'chex.config.ts'),
    "export default { nameLeaks: { folders: ['src'], names: ['teapot'] } };\n",
  );

  await expect(readChexConfig(ctx.root)).resolves.toStrictEqual({
    nameLeaks: { folders: ['src'], names: ['teapot'] },
  });
});

test('it refuses a chex.config.ts with no default export', async () => {
  const ctx = await setupTest();

  await writeFile(
    join(ctx.root, 'chex.config.ts'),
    "export const nameLeaks = { folders: ['src'], names: ['teapot'] };\n",
  );

  await expect(readChexConfig(ctx.root)).rejects.toThrowWithMessage(
    Error,
    'chex.config.ts has no default export; export the config as its default',
  );
});

test('it refuses a repo with no chex.config.ts', async () => {
  const ctx = await setupTest();

  await expect(readChexConfig(ctx.root)).rejects.toThrowWithMessage(
    Error,
    'no chex.config.ts at the repo root; add one to run the check',
  );
});
