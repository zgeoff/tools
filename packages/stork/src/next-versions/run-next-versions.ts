import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isRecord } from '@zgeoff/std';
import { collectNextVersions } from './collect-next-versions.ts';
import type { NextPackage, WorkspacePackage } from './types.ts';

export interface NextVersionsOptions {
  readonly repoRoot: string;
  readonly releaseBranch: string;
  readonly runNumber: number;

  // The environment of each git call.
  readonly env: Readonly<Record<string, string | undefined>>;
}

// Rewrites the package.json of each package that gets a next version, and returns those packages.
// A missing release branch means no release is pending, so nothing changes.
export async function runNextVersions(options: NextVersionsOptions): Promise<NextPackage[]> {
  const branchManifest = await readBranchManifest(options);
  const config = await readJSON(join(options.repoRoot, 'release-please-config.json'));
  const mainVersions = await readJSON(join(options.repoRoot, '.release-please-manifest.json'));
  const packages = await readWorkspacePackages(options.repoRoot);

  const componentPaths =
    isRecord(config) && isRecord(config['packages']) ? Object.keys(config['packages']) : [];

  const next = collectNextVersions({
    componentPaths,
    mainVersions,
    branchVersions: branchManifest === undefined ? undefined : JSON.parse(branchManifest),
    packages,
    runNumber: options.runNumber,
  });

  for (const nextPackage of next) {
    await writeFile(
      join(options.repoRoot, nextPackage.folder, 'package.json'),
      `${JSON.stringify(nextPackage.manifest, null, 2)}\n`,
    );
  }

  return next;
}

async function readBranchManifest(options: NextVersionsOptions): Promise<string | undefined> {
  const ref = `refs/heads/${options.releaseBranch}`;

  const listed = await runGit(options, ['ls-remote', '--exit-code', 'origin', ref]);

  // ls-remote --exit-code exits 2 when origin has no such ref.
  if (listed.exitCode === 2) {
    return undefined;
  }

  pickGitOutput(listed, 'ls-remote');

  const fetched = await runGit(options, ['fetch', '--quiet', '--depth=1', 'origin', ref]);

  pickGitOutput(fetched, 'fetch');

  const shown = await runGit(options, ['show', 'FETCH_HEAD:.release-please-manifest.json']);

  return pickGitOutput(shown, 'show');
}

interface GitResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function runGit(options: NextVersionsOptions, args: readonly string[]): Promise<GitResult> {
  const child = Bun.spawn(['git', ...args], {
    cwd: options.repoRoot,
    env: { ...options.env },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  return { exitCode, stdout, stderr };
}

function pickGitOutput(result: GitResult, command: string): string {
  if (result.exitCode !== 0) {
    throw new Error(
      `git ${command} failed with exit code ${result.exitCode}: ${result.stderr.trim()}`,
    );
  }

  return result.stdout;
}

async function readJSON(path: string): Promise<unknown> {
  const text = await readFile(path, 'utf8');

  return JSON.parse(text);
}

async function readWorkspacePackages(repoRoot: string): Promise<WorkspacePackage[]> {
  const root = await readJSON(join(repoRoot, 'package.json'));

  const patterns = pickWorkspacePatterns(root);

  const excluded = patterns
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => new Bun.Glob(pattern.slice(1)));

  const packages: WorkspacePackage[] = [];

  for (const pattern of patterns.filter((value) => !value.startsWith('!'))) {
    const glob = new Bun.Glob(`${pattern}/package.json`);

    for await (const path of glob.scan({ cwd: repoRoot })) {
      const folder = dirname(path);

      const manifest = await readJSON(join(repoRoot, path));

      // `!packages/api` and `!packages/api/**` both exclude the folder, and only the first matches
      // the folder's own path.
      const isExcluded = excluded.some(
        (exclusion) => exclusion.match(folder) || exclusion.match(path),
      );

      if (isRecord(manifest) && !isExcluded) {
        packages.push({ folder, manifest });
      }
    }
  }

  return packages.toSorted((left, right) => left.folder.localeCompare(right.folder));
}

// Bun takes `workspaces` as a list of globs, or as an object whose `packages` holds the list.
function pickWorkspacePatterns(root: unknown): string[] {
  const workspaces = isRecord(root) ? root['workspaces'] : undefined;
  const list = isRecord(workspaces) ? workspaces['packages'] : workspaces;

  return Array.isArray(list) ? list.filter((value) => typeof value === 'string') : [];
}
