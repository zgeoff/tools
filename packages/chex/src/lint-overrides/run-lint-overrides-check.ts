import type { RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';
import { buildTrackedTree } from './build-tracked-tree.ts';
import { collectConfigReport } from './collect-config-report.ts';
import { parseTreeEntries } from './parse-tree-entries.ts';
import type { LintOverrideFinding } from './types.ts';

export interface LintOverridesCheckOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
}

// The check reads the files as HEAD holds them, so a push checks what it sends. Each file is read
// once: the report names the files it still needs, and the loop reads them and asks again.
export function runLintOverridesCheck(
  options: Readonly<LintOverridesCheckOptions>,
): LintOverrideFinding[] {
  const entries = parseTreeEntries(runGit(options, ['ls-tree', '-r', '-z', 'HEAD']));

  const linkTargets = new Map(
    entries
      .filter((entry) => entry.isLink)
      .map((entry) => [entry.path, runGit(options, ['show', `HEAD:${entry.path}`])]),
  );

  const tree = buildTrackedTree(entries, linkTargets);

  const texts = new Map<string, string>();

  for (;;) {
    const report = collectConfigReport(tree, texts);

    if (report.missing.length === 0) {
      return report.findings;
    }

    for (const file of report.missing) {
      texts.set(file, runGit(options, ['show', `HEAD:${file}`]));
    }
  }
}

function runGit(options: Readonly<LintOverridesCheckOptions>, args: readonly string[]): string {
  const result = options.runProgram(['git', ...args], { cwd: options.cwd, env: options.env });

  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }

  return result.stdout;
}

// Returns the exit code: 0 when clean, 1 with a finding, and 2 when the check cannot run.
export function runLintOverridesCommand(): number {
  try {
    const findings = runLintOverridesCheck({ cwd: process.cwd(), env: process.env, runProgram });

    for (const finding of findings) {
      process.stdout.write(`${finding.path}: ${finding.message}\n`);
    }

    return findings.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(
      `lint-overrides: ${error instanceof Error ? error.message : String(error)}\n`,
    );

    return 2;
  }
}

if (import.meta.main) {
  process.exitCode = runLintOverridesCommand();
}
