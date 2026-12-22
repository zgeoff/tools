import { createLintTree } from './create-lint-tree.ts';
import type { FileTree, RuleSettings } from './create-lint-tree.ts';
import { runESLintLinter } from './run-eslint-linter.ts';
import type { RigLanes } from './run-eslint-verify.ts';
import type { OxlintRun } from './run-oxlint.ts';

export async function runLintTree(
  files: FileTree,
  target: string,
  rules: RuleSettings,
  rigLanes: RigLanes = null,
): Promise<OxlintRun> {
  const directory = await createLintTree(files, rules);

  return runESLintLinter(directory, target, rules, rigLanes);
}
