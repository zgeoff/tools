import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTempDir } from './create-temp-dir.ts';
import { readInputsHash } from './read-inputs-hash.ts';
import { writeTreeFiles } from './write-tree-files.ts';

function setupTest() {
  return { root: createTempDir('input-hash').path };
}

test('it keeps the existing template key for overlapping globs and binary input', async () => {
  const ctx = setupTest();

  await writeTreeFiles(ctx.root, { 'src/z.txt': 'plum\n' });
  await writeFile(join(ctx.root, '.hidden'), new Uint8Array([0, 255]));

  const hash = await readInputsHash('planting', ctx.root, ['src/**', '**/*']);

  expect(hash).toBe('80cd8129ba6a6c86');
});

test('it rejects a negated exclusion that would silently discard every input', async () => {
  const ctx = setupTest();
  const hashing = readInputsHash('planting', ctx.root, ['src/**'], ['!./src/generated/**']);

  await expect(hashing).rejects.toThrowWithMessage(TypeError, /negated exclusion/u);
});

test('it keeps the same key for a large binary file', async () => {
  const ctx = setupTest();

  await writeFile(join(ctx.root, 'tree'), new Uint8Array(1024 * 1024).fill(17));

  const hash = await readInputsHash('grove', ctx.root, ['tree']);

  expect(hash).toBe('37c84e993392fc7f');
});
