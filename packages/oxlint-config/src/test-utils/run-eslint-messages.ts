import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isRecord } from '@zgeoff/std';
import type { RuleSettings } from './create-lint-tree.ts';
import { readSourcePaths } from './read-source-paths.ts';
import { runESLintVerify } from './run-eslint-verify.ts';
import type { LintMessage } from './run-lint-messages.ts';

// What runLintMessages returns, from one rule run in this process over the files and folders named.
export async function runESLintMessages(
  directory: string,
  rule: string,
  targets: readonly string[],
): Promise<LintMessage[]> {
  const rules = await readRules(directory);
  const found = await Promise.all(targets.map((target) => readSourcePaths(directory, target)));
  const verified = await runESLintVerify(directory, found.flat(), rules);

  return verified
    .flatMap((file) =>
      file.messages
        .filter((message) => message.ruleId === rule)
        .map((message) => ({
          filename: file.target,
          line: message.line,
          message: message.message,
        })),
    )
    .toSorted(
      (left, right) => left.filename.localeCompare(right.filename) || left.line - right.line,
    );
}

async function readRules(directory: string): Promise<RuleSettings> {
  const text = await readFile(join(directory, '.oxlintrc.json'), 'utf8');

  const config: unknown = JSON.parse(text);
  const rules: unknown = isRecord(config) ? config['rules'] : null;

  if (!isRecord(rules)) {
    throw new TypeError(`the config in ${directory} names no rules`);
  }

  return rules;
}
