import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readFileHead } from './read-file-head.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-file-head-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test('it reads the first 256 bytes of a file', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'brew'), `${'a'.repeat(256)}tail`);

  expect(readFileHead(join(ctx.directory, 'brew'))).toBe('a'.repeat(256));
});

test('it reads a folder, a link and a missing path as empty', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'vendor'));
  await writeFile(join(ctx.directory, 'brew'), '#!/bin/sh\n');
  await symlink('brew', join(ctx.directory, 'pour'));

  expect(
    ['vendor', 'pour', 'gone'].map((name) => readFileHead(join(ctx.directory, name))),
  ).toStrictEqual(['', '', '']);
});
