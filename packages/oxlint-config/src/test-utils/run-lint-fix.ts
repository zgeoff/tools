import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Rule } from 'eslint';
import { createLintTree } from './create-lint-tree.ts';
import type { RuleSettings } from './create-lint-tree.ts';
import { runESLintLinter } from './run-eslint-linter.ts';
import { runESLintVerify } from './run-eslint-verify.ts';

export interface LintFixRun {
  fixed: string;

  // what a lint of the fixed file prints
  stdout: string;
}

// Fixes one file as `oxlint --fix` does. ESLint's own fixer repeats until nothing changes, where
// oxlint makes one pass.
export async function runLintFix(
  source: string,
  target: string,
  rules: RuleSettings,
): Promise<LintFixRun> {
  const directory = await createLintTree({ [target]: source }, rules);

  const path = join(directory, target);

  const verified = await runESLintVerify(directory, [target], rules);

  const fixes = verified.flatMap((file) => file.messages.flatMap((message) => message.fix ?? []));

  await writeFile(path, toFixedSource(source, fixes));

  const after = await runESLintLinter(directory, target, rules);

  return { fixed: await readFile(path, 'utf8'), stdout: after.stdout };
}

// one pass keeps the first of two fixes that overlap, and leaves the second for the next run
function toFixedSource(source: string, fixes: readonly Rule.Fix[]): string {
  const parts: string[] = [];
  let end = 0;

  for (const fix of fixes.toSorted((left, right) => left.range[0] - right.range[0])) {
    if (fix.range[0] >= end) {
      parts.push(source.slice(end, fix.range[0]), fix.text);

      end = fix.range[1];
    }
  }

  return [...parts, source.slice(end)].join('');
}
