import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readWorkspaceMembers } from './read-workspace-members.ts';

async function setupTest() {
  const root = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-workspace-members-')));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  return { root };
}

test.each([
  { title: 'a workspaces array', workspaces: ['libs/*'] },
  { title: 'a workspaces object', workspaces: { packages: ['./libs/*/'] } },
])('it lists the packages that $title names', async (row) => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.root, {
    'package.json': JSON.stringify({ workspaces: row.workspaces }),
    'libs/spout/package.json': JSON.stringify({ name: 'spout' }),
    'libs/lid/package.json': JSON.stringify({ name: 'lid' }),
    'libs/notes.md': 'none\n',
  });

  expect(readWorkspaceMembers(ctx.root)).toIncludeSameMembers([
    { name: 'spout', folder: join(ctx.root, 'libs/spout') },
    { name: 'lid', folder: join(ctx.root, 'libs/lid') },
  ]);
});

test('it leaves out a package that a negated pattern excludes', async () => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.root, {
    'package.json': JSON.stringify({ workspaces: ['libs/*', '!libs/lid'] }),
    'libs/spout/package.json': JSON.stringify({ name: 'spout' }),
    'libs/lid/package.json': JSON.stringify({ name: 'lid' }),
  });

  expect(readWorkspaceMembers(ctx.root)).toStrictEqual([
    { name: 'spout', folder: join(ctx.root, 'libs/spout') },
  ]);
});

test.each([
  { title: 'no workspaces', files: { 'package.json': '{}' } },
  { title: 'no package.json', files: {} },
  { title: 'a package.json that is not JSON', files: { 'package.json': '{' } },
  { title: 'workspaces that are not patterns', files: { 'package.json': '{"workspaces":[1]}' } },
])('it returns null for $title', async (row) => {
  const ctx = await setupTest();

  await writeTreeFiles(ctx.root, row.files);

  expect(readWorkspaceMembers(ctx.root)).toBeNull();
});
