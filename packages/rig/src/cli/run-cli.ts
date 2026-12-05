import { match } from 'ts-pattern';
import { runBench } from '../bench/run-bench.ts';
import type { BenchDeps } from '../bench/run-bench.ts';
import { runEval } from '../eval/run-eval.ts';
import type { EvalDeps } from '../eval/run-eval.ts';
import { runInit } from '../init/run-init.ts';
import type { InitDeps } from '../init/run-init.ts';
import type { LaneDeps } from '../lanes/run-lane.ts';
import { runLane } from '../lanes/run-lane.ts';
import { RIG_TEST_RUN_MARKER } from '../rig-test-run-marker.ts';
import type { RigConfig, RigRun } from '../types.ts';
import { findTimeoutArg } from '../unit/find-timeout-arg.ts';
import type { RelatedTestDeps } from '../unit/run-related-tests.ts';
import { runRelatedTests } from '../unit/run-related-tests.ts';
import { runUnit } from '../unit/run-unit.ts';
import type { UnitDeps } from '../unit/run-unit.ts';
import { commandNames, isCommandName } from './is-command-name.ts';
import { pickWideRunRefusal } from './pick-wide-run-refusal.ts';
import { readCLIArgs } from './read-cli-args.ts';

export interface CLIDeps
  extends LaneDeps, UnitDeps, RelatedTestDeps, InitDeps, BenchDeps, EvalDeps {
  readonly readPeakResetWarning: () => string | null;
}

export async function runCLI(
  argv: readonly string[],
  outerRun: RigRun,
  deps: CLIDeps,
): Promise<number> {
  const run = { ...outerRun, environment: { ...outerRun.environment, [RIG_TEST_RUN_MARKER]: '1' } };

  const args = await readCLIArgs(argv);

  if (typeof args === 'string') {
    deps.output.err(`rig: ${args}\n`);

    return 2;
  }

  const config = await deps.readConfig(run.repoRoot);

  const command = args.command;

  if (isCommandName(command)) {
    return match(command)
      .with('bench', () => runBench(args.extraArgs, config, run, deps))
      .with('eval', () => runEval(args.extraArgs, run, deps))
      .with('init', () => runInit(run.repoRoot, config, deps))
      .with('related', () => {
        writePeakResetWarning(deps);

        return runRelatedTests(args.extraArgs, config, run, deps);
      })
      .exhaustive();
  }

  const lane = config.lanes.find((candidate) => candidate.name === command);

  if (lane === undefined) {
    return reportUsage(config, deps, command);
  }

  // A forwarded timeout would override the lane's limit, and the pre-push timeout check reads only
  // `bun test` scripts, so a `rig <lane> --timeout=<n>` script would pass it unseen.
  const timeoutArg = findTimeoutArg(args.extraArgs);

  if (timeoutArg !== undefined) {
    deps.output.err(
      `rig: rig ${command} refuses ${timeoutArg}, because the lane limit lives in rig.config.ts\n`,
    );

    return 2;
  }

  if (args.hasIsolateOption) {
    deps.output.err(
      `rig: rig ${command} refuses --isolate, because every lane runs its files in one global per process\n`,
    );

    return 2;
  }

  // Two tests that overlap share the process's one peak memory mark, so neither reading is its own.
  if (args.hasConcurrentOption) {
    deps.output.err(
      `rig: rig ${command} refuses --concurrent, because per-test memory readings need tests to run one at a time\n`,
    );

    return 2;
  }

  const refusal = pickWideRunRefusal({
    command,
    args: args.extraArgs,
    repoRoot: run.repoRoot,
    environment: outerRun.environment,
    trackedFiles: await deps.readTrackedFiles(run.repoRoot),
  });

  if (refusal !== null) {
    deps.output.err(refusal);

    return 2;
  }

  writePeakResetWarning(deps);

  return lane.name === 'unit'
    ? runUnit(config, args.extraArgs, run, deps)
    : runLane({ config, lane, extraArgs: args.extraArgs }, run, deps);
}

function writePeakResetWarning(deps: CLIDeps): void {
  const warning = deps.readPeakResetWarning();

  if (warning !== null) {
    deps.output.err(warning);
  }
}

function reportUsage(config: RigConfig, deps: CLIDeps, command: string): number {
  const names = [...commandNames, ...config.lanes.map((lane) => lane.name)].join(', ');

  deps.output.err(`rig: unknown command "${command}"; use one of ${names}\n`);

  return 2;
}
