import { join, relative } from 'node:path';
import type { RuleSettings } from './create-lint-tree.ts';
import { runESLintVerify } from './run-eslint-verify.ts';
import type { RigLanes } from './run-eslint-verify.ts';
import type { OxlintRun } from './run-oxlint.ts';

// Prints what oxlint's agent format prints. An oxlint run costs about 220 ms of CPU, mostly starting
// node and loading the plugin; this costs a few. It knows no feature of oxlint's own, such as its
// disable comments or the config's own checks.
export async function runESLintLinter(
  directory: string,
  target: string,
  rules: RuleSettings,
  rigLanes: RigLanes = null,
): Promise<OxlintRun> {
  const verified = await runESLintVerify(directory, [target], rules, rigLanes);

  const name = relative(directory, join(directory, target));

  const messages = verified
    .flatMap((file) => file.messages)
    .toSorted((left, right) => left.line - right.line || left.column - right.column);

  const lines = messages.map(
    (message) =>
      `${name}:${message.line}:${message.column}: ${message.severity === 2 ? 'error' : 'warning'} ${String(message.ruleId).replace('/', '(')}): ${message.message}\n`,
  );

  return {
    exitCode: messages.some((message) => message.severity === 2) ? 1 : 0,
    stdout: lines.join(''),
  };
}
