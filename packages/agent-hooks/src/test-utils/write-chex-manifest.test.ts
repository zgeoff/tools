import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { writeChexManifest } from './write-chex-manifest.ts';

test('it writes the manifest where an install leaves it', async () => {
  const folder = createTempDir('write-chex-manifest').path;

  await writeChexManifest(folder, '{"name":"@zgeoff/chex"}');

  const text = await Bun.file(join(folder, 'node_modules/@zgeoff/chex/package.json')).text();

  expect(text).toBe('{"name":"@zgeoff/chex"}');
});
