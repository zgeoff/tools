import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRunFolderPrefix, writeTreeFiles } from '@zgeoff/testing/fs';
import { readGitEnv, runGit } from '@zgeoff/testing/git';
import { processRuntime } from '../browser/process-runtime.ts';
import { readCommandOutput } from '../command/read-command-output.ts';
import { readBranchFiles } from './read-branch-files.ts';

async function setupTest() {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('read-branch-files-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const repoRoot = join(directory, 'bakery');
  const gitEnv = readGitEnv(directory);

  await writeTreeFiles(repoRoot, {
    '.gitignore': 'crumbs/\n',
    'src/loaf.ts': 'export const loaf = 1;\n',
    'src/oven.ts': 'export const oven = 1;\n',
    'src/tray.ts': 'export const tray = 1;\n',
    'src/scale.ts': 'export const scale = 1;\n',
    'src/timer.ts': 'export const timer = 1;\n',
    'src/rack.ts': 'export const rack = 1;\n',
    'docs/recipe.md': '# Recipe\n',
  });

  await runGit(repoRoot, gitEnv, ['init', '--quiet']);
  await runGit(repoRoot, gitEnv, ['add', '-A']);
  await runGit(repoRoot, gitEnv, ['commit', '--quiet', '-m', 'start the bakery']);

  return {
    repoRoot,
    gitEnv,
    runGit: (args: readonly string[]) => runGit(repoRoot, gitEnv, [...args]),
    readBranchFiles: (folder: string) =>
      readBranchFiles(folder, gitEnv, {
        readCommandOutput: (command, options) =>
          readCommandOutput(command, options, processRuntime),
      }),
  };
}

test('it lists committed, staged, unstaged, untracked, deleted and both sides of renamed files', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await writeFile(join(ctx.repoRoot, 'src/loaf.ts'), 'export const loaf = 2;\n');

  await ctx.runGit(['mv', 'src/oven.ts', 'src/kiln.ts']);
  await ctx.runGit(['rm', '--quiet', 'src/tray.ts']);
  await ctx.runGit(['commit', '--quiet', '-am', 'change the bakery']);

  await writeFile(join(ctx.repoRoot, 'src/scale.ts'), 'export const scale = 2;\n');

  await ctx.runGit(['add', 'src/scale.ts']);

  await writeFile(join(ctx.repoRoot, 'src/timer.ts'), 'export const timer = 2;\n');
  await writeFile(join(ctx.repoRoot, 'src/bun.ts'), 'export const bun = 1;\n');
  await writeTreeFiles(ctx.repoRoot, { 'crumbs/left.ts': 'export {};\n' });

  const files = await ctx.readBranchFiles(ctx.repoRoot);

  expect(files).toStrictEqual({
    kind: 'files',
    paths: [
      'src/kiln.ts',
      'src/loaf.ts',
      'src/oven.ts',
      'src/tray.ts',
      'src/scale.ts',
      'src/timer.ts',
      'src/bun.ts',
    ],
  });
});

test('it lists the paths under the folder it runs in, relative to that folder', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await writeFile(join(ctx.repoRoot, 'src/loaf.ts'), 'export const loaf = 2;\n');
  await writeFile(join(ctx.repoRoot, 'docs/recipe.md'), '# Recipe two\n');
  await writeFile(join(ctx.repoRoot, 'src/bun.ts'), 'export const bun = 1;\n');

  const files = await ctx.readBranchFiles(join(ctx.repoRoot, 'src'));

  expect(files).toStrictEqual({ kind: 'files', paths: ['loaf.ts', 'bun.ts'] });
});

test('it lists only the branch, leaving out what origin/main gained since the branch left it', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['checkout', '--quiet', '-b', 'feature']);

  await writeFile(join(ctx.repoRoot, 'src/rack.ts'), 'export const rack = 2;\n');

  await ctx.runGit(['commit', '--quiet', '-am', 'change the rack']);
  await ctx.runGit(['checkout', '--quiet', 'main']);

  await writeFile(join(ctx.repoRoot, 'src/loaf.ts'), 'export const loaf = 3;\n');

  await ctx.runGit(['commit', '--quiet', '-am', 'change the loaf on main']);
  await ctx.runGit(['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  await ctx.runGit(['checkout', '--quiet', 'feature']);

  const files = await ctx.readBranchFiles(ctx.repoRoot);

  expect(files).toStrictEqual({ kind: 'files', paths: ['src/rack.ts'] });
});

test('it gives the fetch command when origin/main is missing', async () => {
  const ctx = await setupTest();
  const files = await ctx.readBranchFiles(ctx.repoRoot);

  expect(files).toStrictEqual({
    kind: 'invalid',
    message:
      "origin/main is missing, so the branch's changed files are unknown; run git fetch origin main:refs/remotes/origin/main, adding --unshallow in a shallow clone, or name the changed files",
  });
});

test('it gives the fetch command when HEAD shares no history with origin/main', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['checkout', '--quiet', '--orphan', 'pantry']);
  await ctx.runGit(['commit', '--quiet', '-m', 'start the pantry']);
  await ctx.runGit(['update-ref', 'refs/remotes/origin/main', 'pantry']);
  await ctx.runGit(['checkout', '--quiet', 'main']);

  const files = await ctx.readBranchFiles(ctx.repoRoot);

  expect(files).toStrictEqual({
    kind: 'invalid',
    message:
      "HEAD shares no history with origin/main, so the branch's changed files are unknown; run git fetch origin main:refs/remotes/origin/main, adding --unshallow in a shallow clone, or name the changed files",
  });
});

test('it lists a committed change that the work tree puts back', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await writeFile(join(ctx.repoRoot, 'src/loaf.ts'), 'export const loaf = 2;\n');

  await ctx.runGit(['commit', '--quiet', '-am', 'change the loaf']);

  await writeFile(join(ctx.repoRoot, 'src/loaf.ts'), 'export const loaf = 1;\n');

  const files = await ctx.readBranchFiles(ctx.repoRoot);

  expect(files).toStrictEqual({ kind: 'files', paths: ['src/loaf.ts'] });
});

test('it reads paths from its own folder when a hook exports GIT_DIR', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['update-ref', 'refs/remotes/origin/main', 'HEAD']);

  await writeFile(join(ctx.repoRoot, 'src/loaf.ts'), 'export const loaf = 2;\n');
  await writeFile(join(ctx.repoRoot, 'docs/recipe.md'), '# Recipe two\n');

  const files = await readBranchFiles(
    join(ctx.repoRoot, 'src'),
    { ...ctx.gitEnv, GIT_DIR: join(ctx.repoRoot, '.git') },
    {
      readCommandOutput: (command, options) => readCommandOutput(command, options, processRuntime),
    },
  );

  expect(files).toStrictEqual({ kind: 'files', paths: ['loaf.ts'] });
});

test('it gives the fetch command when only a tag is named origin/main', async () => {
  const ctx = await setupTest();

  await ctx.runGit(['tag', 'origin/main']);

  const files = await ctx.readBranchFiles(ctx.repoRoot);

  expect(files).toMatchObject({ kind: 'invalid' });
});
