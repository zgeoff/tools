import { createLintTree } from './create-lint-tree.ts';
import type { RuleSettings } from './create-lint-tree.ts';
import { runESLintLinter } from './run-eslint-linter.ts';
import type { OxlintRun } from './run-oxlint.ts';

export async function runLint(source: string, rules: RuleSettings): Promise<OxlintRun> {
  const directory = await createLintTree({ 'sample.ts': source }, rules);

  return runESLintLinter(directory, 'sample.ts', rules);
}
