import { onTestFinished } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readRunFolderPrefix } from '@zgeoff/testing/fs';
import type { FileTree, RuleSettings } from './create-lint-tree.ts';
import { runOxlint } from './run-oxlint.ts';
import type { OxlintRun } from './run-oxlint.ts';

export async function runLintExtendingShared(
  files: FileTree,
  target: string,
  rules: RuleSettings,
): Promise<OxlintRun> {
  const directory = await mkdtemp(join(tmpdir(), readRunFolderPrefix('oxlint-config-test-')));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const config = {
    extends: [join(import.meta.dir, '..', '..', 'oxlintrc.json')],
    rules,
  };

  await mkdir(join(directory, '.git'));
  await writeFile(join(directory, '.oxlintrc.json'), JSON.stringify(config));

  await Promise.all(
    Object.entries(files).map(async ([path, content]: readonly [string, string]) => {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }),
  );

  return runOxlint(['-c', join(directory, '.oxlintrc.json'), target], directory);
}
