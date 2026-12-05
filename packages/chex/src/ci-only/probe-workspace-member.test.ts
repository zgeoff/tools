import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { probeWorkspaceMember } from './probe-workspace-member.ts';

async function setupTest() {
  const root = await mkdtemp(join(tmpdir(), readRunFolderPrefix('probe-workspace-member-')));

  onTestFinished(() => rm(root, { recursive: true, force: true }));

  await writeTreeFiles(root, {
    'kitchen/package.json': JSON.stringify({ workspaces: ['libs/*'] }),
    'kitchen/libs/spout/package.json': JSON.stringify({ name: 'spout' }),
    'kitchen/other/package.json': JSON.stringify({ name: 'other' }),
    'single/package.json': JSON.stringify({ name: 'single' }),
  });

  return { root };
}

test.each([
  { folder: 'kitchen/libs/spout', expected: true },
  { folder: 'kitchen', expected: false },
  { folder: 'kitchen/other', expected: false },
  { folder: 'single', expected: false },
  { folder: 'kitchen/missing', expected: false },
])('it returns $expected for $folder', async (row) => {
  const ctx = await setupTest();

  expect(probeWorkspaceMember(join(ctx.root, row.folder))).toBe(row.expected);
});
