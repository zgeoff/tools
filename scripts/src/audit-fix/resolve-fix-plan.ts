import { firstPartyScopes } from '../../../packages/chex/src/dependency-gates/first-party-scopes.ts';
import { parseLockfileRegistryPackages } from '../../../packages/chex/src/dependency-gates/parse-lockfile-registry-names.ts';
import { toSettledResult } from '../../../packages/std/src/promises/to-settled-result.ts';
import type { CommandResult } from '../ci/run-command.ts';
import { collectUnlistedYoungReleases } from './collect-unlisted-young-releases.ts';
import { findDependencyExclude } from './find-dependency-exclude.ts';
import { parseFixPlan } from './parse-fix-plan.ts';
import { parseJSONLine } from './parse-json-line.ts';
import { pickRetryStep } from './pick-retry-step.ts';
import type {
  FixPlan,
  PackageReleases,
  PackageReleasesRead,
  ReleaseAgeBlock,
  ReleaseAgeExclude,
} from './types.ts';
import { writeReleaseAgeExcludes } from './write-release-age-excludes.ts';
import type { BunfigTarget } from './write-release-age-excludes.ts';

interface FixPlanOptions extends BunfigTarget {
  readonly flags: readonly string[];
  readonly runBun: (args: readonly string[]) => Promise<CommandResult>;
  readonly readPackageReleases: (name: string) => Promise<PackageReleasesRead>;
  readonly lockfilePath: string;
  readonly today: string;
  readonly nowMs: number;
}

interface ResolvedFixPlan {
  readonly plan: FixPlan;
  readonly excludes: readonly ReleaseAgeExclude[];

  // The audit-fix excludes the retry rounds dropped because each aged past the gate.
  readonly expiredExcludes: readonly string[];
}

// bun excludes no young dependency of a fix from the gate by itself, so a blocked one gets an
// exclude in bunfig.toml and the fix runs again. A failed run puts bunfig.toml back as it was.
export async function resolveFixPlan(options: FixPlanOptions): Promise<ResolvedFixPlan> {
  const hasBunfig = await options.fileSystem.probePath(options.bunfigPath);

  const original = hasBunfig ? await options.fileSystem.readText(options.bunfigPath) : undefined;

  const resolved = await toSettledResult(runFixRounds(options));

  if (resolved.status === 'fulfilled') {
    return resolved.value;
  }

  if (original !== undefined) {
    await options.fileSystem.writeText(options.bunfigPath, original);
  }

  throw resolved.reason;
}

async function runFixRounds(options: FixPlanOptions): Promise<ResolvedFixPlan> {
  const args = ['audit', 'fix', '--json', '--ignore-scripts', ...options.flags];
  const command = `bun ${args.join(' ')}`;
  const excludes: ReleaseAgeExclude[] = [];
  const expiredExcludes: string[] = [];

  const releases = new Map<string, PackageReleases>();

  let gateSeconds = 0;

  for (;;) {
    const run = await options.runBun(args);

    const step = pickRetryStep(
      run,
      excludes.map((exclude) => exclude.name),
    );

    if (step.kind === 'done') {
      const plan = parseJSONLine(run, command, parseFixPlan);

      await requireListedYoungReleases(options, { plan, excludes, releases, gateSeconds });

      return { plan, excludes, expiredExcludes };
    }

    if (step.kind === 'repeated') {
      throw buildBlockError(
        step.block,
        'bunfig.toml already excludes it from the gate',
        run.stderr,
      );
    }

    const [first] = step.blocks;

    if (first !== undefined && !(await options.fileSystem.probePath(options.bunfigPath))) {
      throw buildBlockError(first, 'this repo has no bunfig.toml to exclude it in', run.stderr);
    }

    gateSeconds = Math.max(gateSeconds, ...step.blocks.map((block) => block.gateSeconds));

    const found = await Promise.all(
      step.blocks.map((block) => readDependencyExclude(block, options, releases, run.stderr)),
    );

    const added = collectDistinctExcludes(found);

    expiredExcludes.push(...(await writeReleaseAgeExcludes(options, added, options.today)));
    excludes.push(...added);
  }
}

interface ListedReleases {
  readonly plan: FixPlan;
  readonly excludes: readonly ReleaseAgeExclude[];
  readonly releases: ReadonlyMap<string, PackageReleases>;
  readonly gateSeconds: number;
}

async function requireListedYoungReleases(
  options: FixPlanOptions,
  listed: ListedReleases,
): Promise<void> {
  if (listed.excludes.length === 0 || !(await options.fileSystem.probePath(options.lockfilePath))) {
    return;
  }

  const lockfile = await options.fileSystem.readText(options.lockfilePath);

  const unlisted = collectUnlistedYoungReleases({
    locked: parseLockfileRegistryPackages(lockfile),
    excludes: listed.excludes,
    fixes: listed.plan.fixes,
    releases: listed.releases,
    gateSeconds: listed.gateSeconds,
    nowMs: options.nowMs,
  });

  if (unlisted.length > 0) {
    const names = unlisted.map((entry) => `${entry.name}@${entry.version}`).join(', ');

    throw new Error(
      `The audit fix locked ${names}, younger than the release-age gate (minimumReleaseAge, ${listed.gateSeconds} seconds), which only the exclude for another release of the same package let in. audit-fix opens no pull request that takes a young release it doesn't list.`,
    );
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
  releases: Map<string, PackageReleases>,
  stderr: string,
): Promise<ReleaseAgeExclude> {
  if (firstPartyScopes.some((scope) => block.name.startsWith(scope))) {
    return { kind: 'first-party', name: block.name };
  }

  const read = await toSettledResult(options.readPackageReleases(block.name));

  if (read.status === 'rejected') {
    throw buildBlockError(block, `the npm registry request failed: ${String(read.reason)}`, stderr);
  }

  if (read.value.status === 'failed') {
    throw buildBlockError(
      block,
      `the npm registry answered its lookup with HTTP ${read.value.httpStatus}`,
      stderr,
    );
  }

  releases.set(block.name, read.value.releases);

  const exclude = findDependencyExclude(block, read.value.releases);

  if (exclude === undefined) {
    throw buildBlockError(
      block,
      'no version on the npm registry with a publish time matches it',
      stderr,
    );
  }

  return exclude;
}

// Two blocked ranges can need one release; the plan lists that release once.
function collectDistinctExcludes(excludes: readonly ReleaseAgeExclude[]): ReleaseAgeExclude[] {
  return excludes.filter(
    (exclude, index) =>
      excludes.findIndex(
        (other) =>
          other.name === exclude.name &&
          (other.kind === 'first-party' ||
            (exclude.kind !== 'first-party' && other.version === exclude.version)),
      ) === index,
  );
}
