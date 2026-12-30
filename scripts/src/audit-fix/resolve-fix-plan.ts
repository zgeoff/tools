import { toSettledResult } from '../../../packages/std/src/promises/to-settled-result.ts';
import type { FileSystem } from '../ci/file-system.ts';
import type { CommandResult } from '../ci/run-command.ts';
import { buildBunfigWithExcludes } from './build-bunfig-with-excludes.ts';
import { findDependencyExclude } from './find-dependency-exclude.ts';
import { parseFixPlan } from './parse-fix-plan.ts';
import { parseJSONLine } from './parse-json-line.ts';
import { parseReleaseAgeBlocks } from './parse-release-age-blocks.ts';
import type { FixPlan, PackageReleases, ReleaseAgeBlock, ReleaseAgeExclude } from './types.ts';

interface FixPlanOptions {
  readonly flags: readonly string[];
  readonly runBun: (args: readonly string[]) => Promise<CommandResult>;
  readonly readPackageReleases: (name: string) => Promise<PackageReleases | undefined>;
  readonly bunfigPath: string;
  readonly fileSystem: Pick<FileSystem, 'readText' | 'writeText' | 'probePath'>;
}

interface ResolvedFixPlan {
  readonly plan: FixPlan;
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

    // An exclude an earlier round wrote did not lift the gate, so another run would fail the same
    // way.
    const repeated = blocks.find((block) =>
      excludes.some((exclude) => exclude.name === block.name),
    );

    if (repeated !== undefined) {
      throw buildBlockError(repeated, 'bunfig.toml already excludes it from the gate', run.stderr);
    }

    const found = await Promise.all(
      blocks.map((block) => readDependencyExclude(block, options, run.stderr)),
    );

    const added = collectLatestExcludes(found);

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
  const read = await toSettledResult(options.readPackageReleases(block.name));

  if (read.status === 'rejected') {
    throw buildBlockError(block, `the npm registry request failed: ${String(read.reason)}`, stderr);
  }

  if (read.value === undefined) {
    throw buildBlockError(block, 'the npm registry answered with an error status for it', stderr);
  }

  const exclude = findDependencyExclude(block, read.value);

  if (exclude === undefined) {
    throw buildBlockError(
      block,
      'no version on the npm registry with a publish time matches it',
      stderr,
    );
  }

  return exclude;
}

// bunfig.toml excludes a package by name, so of two blocked ranges of one package the exclude
// keeps the date of the release that ages past the gate last.
function collectLatestExcludes(excludes: readonly ReleaseAgeExclude[]): ReleaseAgeExclude[] {
  const latest = new Map<string, ReleaseAgeExclude>();

  for (const exclude of excludes) {
    const kept = latest.get(exclude.name);

    if (kept === undefined || exclude.agesPastGateOn > kept.agesPastGateOn) {
      latest.set(exclude.name, exclude);
    }
  }

  return [...latest.values()];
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
