import { basename } from 'node:path';
import type { RunProgram } from '../program/run-program.ts';
import { runProgram } from '../program/run-program.ts';
import { collectExtendsPaths } from './collect-extends-paths.ts';
import { collectLintOverrideFindings } from './collect-lint-override-findings.ts';
import type { LintOverrideFinding } from './collect-lint-override-findings.ts';
import { collectScriptConfigPaths } from './collect-script-config-paths.ts';
import { resolveTrackedPath } from './resolve-tracked-path.ts';

export interface LintOverridesCheckOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly runProgram: RunProgram;
}

const configPattern = /^\.?oxlintrc(?:\.[\w-]+)*\.jsonc?$/u;

// oxlint loads these configs in code, which chex cannot read.
const codeConfigPattern = /^oxlint\.config\.m?ts$/u;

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
      .filter((entry) => entry.isLink)
      .map((entry) => [entry.path, runGit(options, ['show', `HEAD:${entry.path}`])]),
  );

  const files = new Set(entries.filter((entry) => !entry.isLink).map((entry) => entry.path));

  const codeFindings = entries
    .filter((entry) => codeConfigPattern.test(basename(entry.path)))
    .map((entry) => ({ path: entry.path, message: codeConfigMessage }));

  const scriptPaths = entries
    .filter((entry) => !entry.isLink && basename(entry.path) === 'package.json')
    .flatMap((entry) =>
      collectScriptConfigPaths(entry.path, runGit(options, ['show', `HEAD:${entry.path}`])),
    );

  const rootPaths = [
    ...paths.filter((path) => configPattern.test(basename(path))),
    ...scriptPaths,
  ].toSorted();

  return [...codeFindings, ...runConfigChecks(options, { links, files, rootPaths, isToolsRepo })];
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

const codeConfigMessage =
  'chex reads only JSON configs, so write the config as a plain `.oxlintrc.json` file that HEAD holds';

const unreadableMessage =
  'oxlint may read this config, but chex cannot read it from HEAD; commit the config as a plain `.oxlintrc.json` file that HEAD holds';

interface ConfigWalk {
  readonly links: ReadonlyMap<string, string>;
  readonly files: ReadonlySet<string>;
  readonly rootPaths: readonly string[];
  readonly isToolsRepo: boolean;
}

// Checks each config path once, then each config that it extends, and each file once however many
// paths lead to it.
function runConfigChecks(
  options: Readonly<LintOverridesCheckOptions>,
  walk: Readonly<ConfigWalk>,
): LintOverrideFinding[] {
  const findings: LintOverrideFinding[] = [];
  const queue = [...walk.rootPaths];

  const visitedPaths = new Set<string>();
  const checkedFiles = new Set<string>();

  for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
    if (visitedPaths.has(path)) {
      continue;
    }

    visitedPaths.add(path);

    const filePath = resolveTrackedPath(path, walk.links, walk.files);

    if (filePath === null) {
      findings.push({ path, message: unreadableMessage });
      continue;
    }

    const text = runGit(options, ['show', `HEAD:${filePath}`]);

    if (!checkedFiles.has(filePath)) {
      checkedFiles.add(filePath);
      findings.push(...collectLintOverrideFindings(path, text, walk.isToolsRepo));
    }

    queue.push(...collectExtendsPaths(path, text));
  }

  return findings;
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
