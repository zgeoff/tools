import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { RigConfig, RigRun } from '../types.ts';
import type { BranchFiles } from '../workspace/read-branch-files.ts';
import { buildTestSelection } from './build-test-selection.ts';
import { collectBunfigTests } from './collect-bunfig-tests.ts';
import { collectImportingTests } from './collect-importing-tests.ts';
import { collectUnimportedHelperTests } from './collect-unimported-helper-tests.ts';
import { pickRelatedTestPlan } from './pick-related-test-plan.ts';
import type { ImportEdge } from './read-import-edges.ts';
import type { WorkerCount } from './read-worker-count.ts';
import { resolveRelatedTests } from './resolve-related-tests.ts';
import type { RelatedTestSources } from './resolve-related-tests.ts';
import type { UnitRunDeps } from './run-unit-tests.ts';
import { runUnitTests } from './run-unit-tests.ts';
import type { RelatedTest } from './types.ts';

const maxTestFiles = 50;

export interface RelatedTestDeps extends UnitRunDeps {
  readonly sources: Readonly<RelatedTestSources>;

  readonly readWorkerCount: () => Promise<WorkerCount>;

  readonly readImportEdges: (
    repoRoot: string,
    files: readonly string[],
  ) => Promise<readonly ImportEdge[]>;

  readonly readBranchFiles: (
    folder: string,
    environment: RigRun['environment'],
  ) => Promise<BranchFiles>;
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

  // With no paths, the run takes the branch's own changes, so an agent needs no file list.
  const paths =
    options.paths.length > 0
      ? { kind: 'files' as const, paths: options.paths }
      : await deps.readBranchFiles(run.repoRoot, run.environment);

  if (paths.kind === 'invalid') {
    deps.output.err(`rig related: ${paths.message}\n`);

    return 2;
  }

  const plan = pickRelatedTestPlan({
    related: await readRelatedTests(paths.paths, config, run, deps),
    shared: paths.paths.filter((path) => isSharedTestInput(path, config)),
    maxTestFiles,
  });

  deps.output.out(`rig related: ${plan.message}\n`);

  return match(plan)
    .with({ kind: 'none' }, () => 0)
    .with({ kind: 'run' }, (runPlan) => runPlanTests(runPlan.tests, config, run, deps))
    .exhaustive();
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
  const bunfigRequest = { bunfigs: config.bunfigs, trackedFiles, unitTests };

  // An ignored file holds no test, but a test can still reach a helper through it.
  const edges =
    helpers.length === 0
      ? []
      : await deps.readImportEdges(
          run.repoRoot,
          trackedFiles.filter((file) => /\.[cm]?[jt]sx?$/u.test(file) && !file.endsWith('.d.ts')),
        );

  const unitTestSet = new Set(unitTests);

  const importers = collectImportingTests(helpers, edges, unitTestSet);

  const unimported = helpers
    .filter((helper) => collectImportingTests([helper], edges, unitTestSet).length === 0)
    .flatMap((helper) => collectUnimportedHelperTests(helper, bunfigRequest));

  const bunfigTests = bunfigs.flatMap((bunfig) => collectBunfigTests(bunfig, bunfigRequest));

  return [...nearby, ...importers, ...bunfigTests, ...unimported];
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

  return match(selection)
    .with({ kind: 'lane' }, (lane) => lane.files)
    .otherwise(() => []);
}

// A host with one worker runs each file slower than CI, and a test that passes there must not fail
// the push.
const slowHostTestTimeoutMs = 15_000;

async function runPlanTests(
  tests: readonly RelatedTest[],
  config: RigConfig,
  run: RigRun,
  deps: Readonly<RelatedTestDeps>,
): Promise<number> {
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
      tests: tests.map((entry) => entry.test),
      isDiscovery: false,
    },
    run,
    deps,
  );
}
