import { basename } from 'node:path';
import type { RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';
import { collectLintOverrideFindings } from './collect-lint-override-findings.ts';
import type { LintOverrideFinding } from './collect-lint-override-findings.ts';

export interface LintOverridesCheckOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
}

const configPattern = /^\.?oxlintrc(?:\.[\w-]+)*\.jsonc?$/u;

// The check reads the files as HEAD holds them, so a push checks what it sends.
export function runLintOverridesCheck(
  options: Readonly<LintOverridesCheckOptions>,
): LintOverrideFinding[] {
  const paths = runGit(options, ['ls-tree', '-r', '-z', '--name-only', 'HEAD']).split('\0');

  const isToolsRepo =
    readManifestName(options, paths, 'package.json') === 'tools' &&
    readManifestName(options, paths, 'packages/std/package.json') === '@zgeoff/std';

  return paths
    .filter((path) => configPattern.test(basename(path)))
    .flatMap((path) =>
      collectLintOverrideFindings(path, runGit(options, ['show', `HEAD:${path}`]), isToolsRepo),
    );
}

function runGit(options: Readonly<LintOverridesCheckOptions>, args: readonly string[]): string {
  const result = options.runProgram(['git', ...args], { cwd: options.cwd, env: options.env });

  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  }

  return result.stdout;
}

function readManifestName(
  options: Readonly<LintOverridesCheckOptions>,
  paths: readonly string[],
  manifestPath: string,
): unknown {
  if (!paths.includes(manifestPath)) {
    return null;
  }

  try {
    const manifest: unknown = JSON.parse(runGit(options, ['show', `HEAD:${manifestPath}`]));

    return typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'name') : null;
  } catch {
    return null;
  }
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
