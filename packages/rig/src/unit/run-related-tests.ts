import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import invariant from 'tiny-invariant';
import { makeIgnoreCheck } from '../config/make-ignore-check.ts';
import type { RigConfig, RigRun } from '../types.ts';
import { buildTestSelection } from './build-test-selection.ts';
import { collectBunfigTests } from './collect-bunfig-tests.ts';
import { collectImportingTests } from './collect-importing-tests.ts';
import { pickRelatedTestPlan } from './pick-related-test-plan.ts';
import type { ImportEdge } from './read-import-edges.ts';
import type { WorkerCount } from './read-worker-count.ts';
import { resolveRelatedTests } from './resolve-related-tests.ts';
import type { RelatedTestSources } from './resolve-related-tests.ts';
import type { UnitRunDeps } from './run-unit-tests.ts';
import { runUnitTests } from './run-unit-tests.ts';
import type { RelatedTest } from './types.ts';

// A host with one worker runs each file slower than CI, and a test that passes there must not fail
// the push.
const slowHostTestTimeoutMs = 15_000;
const maxTestFiles = 50;

export interface RelatedTestDeps extends UnitRunDeps {
  readonly sources: Readonly<RelatedTestSources>;

  readonly readWorkerCount: () => Promise<WorkerCount>;

  readonly readImportEdges: (
    repoRoot: string,
    files: readonly string[],
  ) => Promise<readonly ImportEdge[]>;
}

// The related run is the unit lane, in this process, on the tests that the changed files reach.
export async function runRelatedTests(
  args: readonly string[],
  config: RigConfig,
  run: RigRun,
  deps: Readonly<RelatedTestDeps>,
): Promise<number> {
  const options = parseRelatedTestArgs(args);

  if (options.kind === 'invalid') {
    deps.output.err(`rig related: ${options.message}\n`);

    return 2;
  }

  const plan = pickRelatedTestPlan({
    related: await readRelatedTests(options.paths, config, run, deps),
    shared: options.paths.filter((path) => isSharedTestInput(path, config)),
    maxTestFiles,
  });

  deps.output.out(`rig related: ${plan.message}\n`);

  if (plan.kind === 'none') {
    return 0;
  }

  const workers = await deps.readWorkerCount();

  if (workers.kind === 'invalid') {
    deps.output.err(`rig related: ${workers.message}\n`);

    return 2;
  }

  const timeoutArgs = workers.count === 1 ? [`--timeout=${slowHostTestTimeoutMs}`] : [];

  return runUnitTests(
    config,
    {
      workerCount: workers.count,
      flags: timeoutArgs,
      tests: plan.tests.map((entry) => entry.test),
      isDiscovery: false,
    },
    run,
    deps,
  );
}

type RelatedTestArgs =
  | { readonly kind: 'valid'; readonly paths: readonly string[] }
  | { readonly kind: 'invalid'; readonly message: string };

// parseArgs throws on an option it does not declare, which the caller reports as a refused input.
function parseRelatedTestArgs(args: readonly string[]): RelatedTestArgs {
  try {
    return {
      kind: 'valid',
      paths: parseArgs({ args: [...args], options: {}, allowPositionals: true }).positionals,
    };
  } catch (error) {
    return { kind: 'invalid', message: error instanceof Error ? error.message : String(error) };
  }
}

// A changed file brings its sibling test. A shared helper brings the unit tests that import it, and
// a bunfig brings a spread of the tests that run under it, because neither has a sibling that covers
// what it reaches.
async function readRelatedTests(
  paths: readonly string[],
  config: RigConfig,
  run: RigRun,
  deps: Readonly<RelatedTestDeps>,
): Promise<RelatedTest[]> {
  const nearby = paths.flatMap((path) =>
    resolveRelatedTests([path], config, deps.sources).map((test): RelatedTest =>
      test === path ? { kind: 'changed', test } : { kind: 'sibling', test, source: path },
    ),
  );

  const shared = paths.filter((path) => isSharedTestInput(path, config));

  if (shared.length === 0) {
    return nearby;
  }

  const trackedFiles = await deps.readTrackedFiles(run.repoRoot);
  const unitTests = await readUnitTests(config, run, trackedFiles, deps);

  const bunfigs = shared.filter((path) => isBunfig(path, config));
  const helpers = shared.filter((path) => !isBunfig(path, config));
  const isIgnored = makeIgnoreCheck(config.ignore);

  const edges =
    helpers.length === 0
      ? []
      : await deps.readImportEdges(
          run.repoRoot,
          trackedFiles.filter(
            (file) => /\.tsx?$/u.test(file) && !file.endsWith('.d.ts') && !isIgnored(file),
          ),
        );

  const importers = collectImportingTests(helpers, edges, new Set(unitTests));

  const bunfigTests = bunfigs.flatMap((bunfig) =>
    collectBunfigTests(bunfig, { bunfigs: config.bunfigs, trackedFiles, unitTests }),
  );

  return [...nearby, ...importers, ...bunfigTests];
}

// A shared helper, a bunfig.toml or a bunfig that the config names reaches tests beyond the
// siblings of the files it changes.
function isSharedTestInput(path: string, config: RigConfig): boolean {
  return /(?:^|\/)test-utils\//u.test(path) || isBunfig(path, config);
}

function isBunfig(path: string, config: RigConfig): boolean {
  return basename(path) === 'bunfig.toml' || config.bunfigs.some((bunfig) => bunfig.path === path);
}

async function readUnitTests(
  config: RigConfig,
  run: RigRun,
  trackedFiles: readonly string[],
  deps: Readonly<RelatedTestDeps>,
): Promise<readonly string[]> {
  const unitLane = config.lanes.find((lane) => lane.name === 'unit');

  invariant(unitLane !== undefined, 'the rig config holds no unit lane');

  const selection = buildTestSelection({
    config,
    lane: unitLane,
    repoRoot: run.repoRoot,
    isWorkspaceRepo: await deps.probeWorkspaceRepo(run.repoRoot),
    trackedFiles,
    args: { paths: [], flags: [] },
  });

  return selection.kind === 'lane' ? selection.files : [];
}
