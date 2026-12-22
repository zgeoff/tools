import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { readShellScripts } from './read-shell-scripts.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-shell-scripts-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory };
}

test.each([
  '#!/bin/sh',
  '#! /bin/sh',
  '#!/bin/bash -e',
  '#!/usr/bin/env bash',
  '#!/usr/bin/env -S bash -e',
  '#!/usr/bin/env -S -i bash',
  '#!/usr/bin/env -S -i LANG=C sh',
  '#!/usr/bin/env -S -u LANG bash',
  '#!/bin/dash',
  '#!/bin/ksh',
  '#!/bin/sh\r',
])('it keeps a file with no extension whose first line is %j', async (line) => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'brew'), `${line}\necho brew\n`);

  expect(readShellScripts(ctx.directory, ['brew'])).toStrictEqual(['brew']);
});

test.each([
  '#!/bin/zsh',
  '#!/usr/bin/env zsh',
  '#!/usr/bin/fish',
  '#!/usr/bin/env bun',
  '#!/usr/bin/env bats',
  '#!/bin/shx',
  '# /bin/sh',
  '',
])('it leaves out a file whose first line is %j', async (line) => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'brew'), `${line}\necho brew\n`);

  expect(readShellScripts(ctx.directory, ['brew'])).toStrictEqual([]);
});

test('it leaves out a file whose shell shebang comes after the first line', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'guide.md'), '# Brew\n#!/bin/sh\n');

  expect(readShellScripts(ctx.directory, ['guide.md'])).toStrictEqual([]);
});

test('it keeps a path that ends in .sh in any case, whatever the file holds', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'BREW.SH'), 'echo brew\n');

  expect(readShellScripts(ctx.directory, ['BREW.SH'])).toStrictEqual(['BREW.SH']);
});

test('it leaves out a template that opens with a shell shebang', async () => {
  const ctx = await setupTest();

  await writeFile(join(ctx.directory, 'brew.tmpl'), '#!/bin/sh\necho {{ .cup }}\n');

  expect(readShellScripts(ctx.directory, ['brew.tmpl'])).toStrictEqual([]);
});

test('it leaves out a folder, a link and a missing path', async () => {
  const ctx = await setupTest();

  await mkdir(join(ctx.directory, 'vendor'));
  await writeFile(join(ctx.directory, 'brew'), '#!/bin/sh\n');
  await symlink('brew', join(ctx.directory, 'pour'));

  expect(readShellScripts(ctx.directory, ['vendor', 'pour', 'gone'])).toStrictEqual([]);
});
