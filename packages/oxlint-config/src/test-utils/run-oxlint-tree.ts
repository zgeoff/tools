import { createLintTree } from './create-lint-tree.ts';
import type { FileTree, RuleSettings } from './create-lint-tree.ts';
import { runOxlint } from './run-oxlint.ts';
import type { OxlintRun } from './run-oxlint.ts';

export async function runOxlintTree(
  files: FileTree,
  target: string,
  rules: RuleSettings,
): Promise<OxlintRun> {
  const directory = await createLintTree(files, rules);

  return runOxlint(
    ['-c', '.oxlintrc.json', '--report-unused-disable-directives-severity', 'error', target],
    directory,
  );
}
