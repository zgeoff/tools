import { match } from 'ts-pattern';
import { runBench } from '../bench/run-bench.ts';
import type { BenchDeps } from '../bench/run-bench.ts';
import { runEval } from '../eval/run-eval.ts';
import type { EvalDeps } from '../eval/run-eval.ts';
import { runInit } from '../init/run-init.ts';
import type { InitDeps } from '../init/run-init.ts';
import type { LaneDeps } from '../lanes/run-lane.ts';
import { runLane } from '../lanes/run-lane.ts';
import type { RigConfig, RigRun } from '../types.ts';
import { findTimeoutArg } from '../unit/find-timeout-arg.ts';
import type { RelatedTestDeps } from '../unit/run-related-tests.ts';
import { runRelatedTests } from '../unit/run-related-tests.ts';
import { runUnit } from '../unit/run-unit.ts';
import type { UnitDeps } from '../unit/run-unit.ts';
import { commandNames, isCommandName } from './is-command-name.ts';
import { readCLIArgs } from './read-cli-args.ts';
import { readWideRunRefusal } from './read-wide-run-refusal.ts';

export interface CLIDeps
  extends LaneDeps, UnitDeps, RelatedTestDeps, InitDeps, BenchDeps, EvalDeps {}

// Every process that rig starts gets this variable, so a repo's test preload can tell a run that
// rig started from a bare `bun test`.
export const rigRunMarkerName = 'RIG_TEST_RUN';

export async function runCLI(
  argv: readonly string[],
  outerRun: RigRun,
  deps: CLIDeps,
): Promise<number> {
  const run = { ...outerRun, environment: { ...outerRun.environment, [rigRunMarkerName]: '1' } };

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
      .with('related', () => runRelatedTests(args.extraArgs, config, run, deps))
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

  const refusal = readWideRunRefusal({
    command,
    args: args.extraArgs,
    repoRoot: run.repoRoot,
    environment: outerRun.environment,
    probeFile: deps.sources.probeFile,
  });

  if (refusal !== null) {
    deps.output.err(refusal);

    return 2;
  }

  return lane.name === 'unit'
    ? runUnit(config, args.extraArgs, run, deps)
    : runLane({ config, lane, extraArgs: args.extraArgs }, run, deps);
}

function reportUsage(config: RigConfig, deps: CLIDeps, command: string): number {
  const names = [...commandNames, ...config.lanes.map((lane) => lane.name)].join(', ');

  deps.output.err(`rig: unknown command "${command}"; use one of ${names}\n`);

  return 2;
}
