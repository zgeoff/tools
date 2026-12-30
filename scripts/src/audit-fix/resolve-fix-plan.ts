import type { FileSystem } from '../ci/file-system.ts';
import type { CommandResult } from '../ci/run-command.ts';
import { buildBunfigWithExcludes } from './build-bunfig-with-excludes.ts';
import type { ReleaseAgeExclude } from './build-bunfig-with-excludes.ts';
import { findDependencyExclude } from './find-dependency-exclude.ts';
import { parseFixPlan } from './parse-fix-plan.ts';
import { parseJSONLine } from './parse-json-line.ts';
import { parseReleaseAgeBlocks } from './parse-release-age-blocks.ts';
import type { FixPlan, PackageReleases, ReleaseAgeBlock } from './types.ts';

export interface FixPlanOptions {
  // The --ignore flags of the advisories the fix leaves alone.
  readonly flags: readonly string[];
  readonly runBun: (args: readonly string[]) => Promise<CommandResult>;
  readonly readPackageReleases: (name: string) => Promise<PackageReleases | undefined>;
  readonly bunfigPath: string;
  readonly fileSystem: Pick<FileSystem, 'readText' | 'writeText' | 'probePath'>;
}

export interface ResolvedFixPlan {
  readonly plan: FixPlan;

  // The excludes written to bunfig.toml for the young dependencies that the fixes need.
  readonly excludes: readonly ReleaseAgeExclude[];
}

// bun excludes no young dependency of a fix from the gate by itself, so a blocked one gets an
// exclude in bunfig.toml and the fix runs again.
export async function resolveFixPlan(options: FixPlanOptions): Promise<ResolvedFixPlan> {
  const args = ['audit', 'fix', '--json', '--ignore-scripts', ...options.flags];
  const command = `bun ${args.join(' ')}`;
  const excludes: ReleaseAgeExclude[] = [];

  for (;;) {
    const run = await options.runBun(args);

    const blocks = run.exitCode === 0 ? [] : parseReleaseAgeBlocks(run.stderr);

    if (blocks.length === 0) {
      return { plan: parseFixPlan(parseJSONLine(run, command)), excludes };
    }

    // An exclude this run wrote did not lift the gate, so another run would fail the same way.
    const repeated = blocks.find((block) =>
      excludes.some((exclude) => exclude.name === block.name),
    );

    if (repeated !== undefined) {
      throw buildBlockError(repeated, 'bunfig.toml already excludes it from the gate', run.stderr);
    }

    const added = await Promise.all(
      blocks.map((block) => readDependencyExclude(block, options, run.stderr)),
    );

    await writeDependencyExcludes(added, blocks, options, run.stderr);

    excludes.push(...added);
  }
}

function buildBlockError(block: ReleaseAgeBlock, reason: string, stderr: string): Error {
  return new Error(
    `An audit fix needs ${block.name}@${block.range}, but the release-age gate (minimumReleaseAge, ${block.gateSeconds} seconds) blocks every matching version, and audit-fix can't add a release-age exclude for it: ${reason}.\nbun's stderr:\n${stderr}`,
  );
}

async function readDependencyExclude(
  block: ReleaseAgeBlock,
  options: FixPlanOptions,
  stderr: string,
): Promise<ReleaseAgeExclude> {
  const releases = await options.readPackageReleases(block.name);

  if (releases === undefined) {
    throw buildBlockError(block, 'the npm registry has no manifest for it', stderr);
  }

  const exclude = findDependencyExclude(block, releases);

  if (exclude === undefined) {
    throw buildBlockError(
      block,
      'no version on the npm registry with a publish time matches it',
      stderr,
    );
  }

  return exclude;
}

async function writeDependencyExcludes(
  excludes: readonly ReleaseAgeExclude[],
  blocks: readonly ReleaseAgeBlock[],
  options: FixPlanOptions,
  stderr: string,
): Promise<void> {
  const [first] = blocks;

  if (first !== undefined && !(await options.fileSystem.probePath(options.bunfigPath))) {
    throw buildBlockError(first, 'this repo has no bunfig.toml to exclude it in', stderr);
  }

  const bunfig = await options.fileSystem.readText(options.bunfigPath);

  await options.fileSystem.writeText(options.bunfigPath, buildBunfigWithExcludes(bunfig, excludes));
}
