import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCommand } from '../ci/run-command.ts';
import { buildCopyPlan } from './build-copy-plan.ts';
import { selectSyncFiles } from './select-sync-files.ts';
import { writeCopyPlan } from './write-copy-plan.ts';

async function setupTest() {
  const marker = 'repo-sync delivers this file from zgeoff/tools';
  const commit = '3f9c2e1a7b0d4c6e8f1a2b3c4d5e6f7a8b9c0d1e';

  const directory = await mkdtemp(
    join(import.meta.dir, readRunFolderPrefix('.test-write-copy-plan-')),
  );

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const sourcePath = '.repo-sync/sync/src/workflow-callers/pr-checks.yml';
  const targetPath = '.github/workflows/pr.yml';

  await mkdir(join(directory, '.repo-sync/sync/src/workflow-callers'), { recursive: true });
  await mkdir(join(directory, '.github/workflows'), { recursive: true });

  return {
    sourcePath,
    targetPath,
    writeFiles: async (files: Record<string, string>) => {
      for (const [path, text] of Object.entries(files)) {
        await writeFile(join(directory, path), text);
      }
    },
    readTarget: () => readFile(join(directory, targetPath), 'utf8'),
    copy: async (files: Parameters<typeof selectSyncFiles>[0]) => {
      const targetText = await readFile(join(directory, targetPath), 'utf8');
      const sourceText = await readFile(join(directory, sourcePath), 'utf8');

      const plan = buildCopyPlan({
        rows: selectSyncFiles(files, 'example/app'),
        existingWorkflows: new Map([[targetPath, { targetText, sourceText }]]),
        marker,
      });

      await writeCopyPlan(
        {
          cwd: directory,
          env: { PATH: process.env['PATH'] },
          runCommand,
          writeOutput: () => {},
          fileSystem: nodeFileSystem,
          commit,
        },
        plan,
      );
    },
  };
}

test('it replaces the pr.yml of the bun-pr entry on disk with the workflow-pr copy, pinned', async () => {
  const ctx = await setupTest();

  await ctx.writeFiles({
    [ctx.targetPath]: `# repo-sync delivers this file from zgeoff/tools\nname: PR\njobs:\n  pr:\n    uses: zgeoff/tools/.github/workflows/bun-checks.yml@3f9c2e1a7b0d4c6e8f1a2b3c4d5e6f7a8b9c0d1e # main\n`,
    [ctx.sourcePath]: `# repo-sync delivers this file from zgeoff/tools\nname: PR\njobs:\n  checks:\n    uses: zgeoff/tools/.github/workflows/checks.yml@main\n`,
  });

  await ctx.copy([
    {
      repo: 'zgeoff/tools',
      source: 'sync/src/workflow-callers/pr-checks.yml',
      target: ctx.targetPath,
    },
  ]);

  const written = await ctx.readTarget();

  expect(written).toBe(
    `# repo-sync delivers this file from zgeoff/tools\nname: PR\njobs:\n  checks:\n    uses: zgeoff/tools/.github/workflows/checks.yml@3f9c2e1a7b0d4c6e8f1a2b3c4d5e6f7a8b9c0d1e # main\n`,
  );
});
