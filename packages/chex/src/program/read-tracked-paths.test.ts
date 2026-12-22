import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { readTrackedPaths } from './read-tracked-paths.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-tracked-paths-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  return { directory, env: readGitEnv(directory) };
}

test('it lists each tracked path as it is, and leaves out an untracked one', async () => {
  const ctx = await setupTest();

  await runGit(ctx.directory, ctx.env, ['init', '--quiet']);
  await writeTreeFiles(ctx.directory, { 'deploy/brew café.sh': '', 'notes.txt': '' });
  await runGit(ctx.directory, ctx.env, ['add', 'deploy']);

  await expect(readTrackedPaths(ctx.directory, ctx.env)).resolves.toStrictEqual([
    'deploy/brew café.sh',
  ]);
});

test('it rejects a folder that is no git repo', async () => {
  const ctx = await setupTest();

  await expect(readTrackedPaths(ctx.directory, ctx.env)).rejects.toThrowWithMessage(
    Error,
    /^git ls-files failed: /u,
  );
});
