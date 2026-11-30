import { basename, posix } from 'node:path';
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
  const entries = parseTreeEntries(runGit(options, ['ls-tree', '-r', '-z', 'HEAD']));
  const paths = entries.map((entry) => entry.path);

  const isToolsRepo =
    readManifestName(options, paths, 'package.json') === 'tools' &&
    readManifestName(options, paths, 'packages/std/package.json') === '@zgeoff/std';

  const links = new Map(
    entries
      .filter((entry) => entry.isLink && configPattern.test(basename(entry.path)))
      .map((entry) => [entry.path, runGit(options, ['show', `HEAD:${entry.path}`])]),
  );

  return collectConfigSources(entries, links).flatMap((config) =>
    collectLintOverrideFindings(
      config.path,
      runGit(options, ['show', `HEAD:${config.sourcePath}`]),
      isToolsRepo,
    ),
  );
}

interface TreeEntry {
  readonly path: string;
  readonly isLink: boolean;
}

// git ls-tree -z prints "<mode> <type> <object>\t<path>" per entry; mode 120000 is a link.
function parseTreeEntries(output: string): TreeEntry[] {
  return output
    .split('\0')
    .filter((line) => line.includes('\t'))
    .map((line) => {
      const tabIndex = line.indexOf('\t');

      return { path: line.slice(tabIndex + 1), isLink: line.startsWith('120000 ') };
    });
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

interface ConfigSource {
  readonly path: string;
  readonly sourcePath: string;
}

// oxlint reads a linked config through its link, so the check reads the file the link points at.
// A link whose target is itself a config is skipped, since that target is checked under its own
// path, and a link whose target HEAD does not hold has nothing to read.
function collectConfigSources(
  entries: readonly TreeEntry[],
  linkTargets: ReadonlyMap<string, string>,
): ConfigSource[] {
  const files = new Set(entries.filter((entry) => !entry.isLink).map((entry) => entry.path));

  return entries
    .filter((entry) => configPattern.test(basename(entry.path)))
    .flatMap((entry): ConfigSource[] => {
      if (!entry.isLink) {
        return [{ path: entry.path, sourcePath: entry.path }];
      }

      const sourcePath = posix.join(posix.dirname(entry.path), linkTargets.get(entry.path) ?? '');

      return files.has(sourcePath) && !configPattern.test(basename(sourcePath))
        ? [{ path: entry.path, sourcePath }]
        : [];
    });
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
