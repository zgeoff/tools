import { join } from 'node:path';
import { match } from 'ts-pattern';
import type { CommandOptions } from '../command/run-command.ts';
import { pickE2EDirs } from '../programs/pick-e2e-dirs.ts';
import { buildTestMemoryRun } from '../test-memory/build-test-memory-run.ts';
import type { RigConfig, RigOutput, RigRun } from '../types.ts';
import { buildDietCommand } from './build-diet-command.ts';
import { buildUnitCommand } from './build-unit-command.ts';
import type { TestRun } from './collect-test-runs.ts';
import { isBailRun, pickBailArgs } from './pick-bail-args.ts';
import type { UnitRunPlanRequest } from './pick-unit-run-plan.ts';
import { pickUnitRunPlan } from './pick-unit-run-plan.ts';

export interface UnitRequest extends UnitRunPlanRequest {
  readonly workerCount: number;
}

export interface UnitRunDeps {
  readonly dietScript: string;

  readonly probeWorkspaceRepo: (repoRoot: string) => Promise<boolean>;

  readonly readTrackedFiles: (repoRoot: string) => Promise<readonly string[]>;

  readonly runCommand: (command: readonly string[], options: CommandOptions) => Promise<number>;

  readonly output: RigOutput;
}

export async function runUnitTests(
  config: RigConfig,
  request: UnitRequest,
  run: RigRun,
  deps: UnitRunDeps,
): Promise<number> {
  const trackedFiles = await deps.readTrackedFiles(run.repoRoot);
  const isWorkspaceRepo = await deps.probeWorkspaceRepo(run.repoRoot);

  return match(pickUnitRunPlan(config, request, trackedFiles))
    .with({ kind: 'refused' }, (refused) => {
      deps.output.err(refused.message);

      return 2;
    })
    .with({ kind: 'runs' }, (plan) =>
      runTestRuns(plan.testRuns, pickE2EDirs(trackedFiles, isWorkspaceRepo), {
        config,
        request,
        run,
        deps,
      }),
    )
    .exhaustive();
}

interface TestRunsContext {
  readonly config: RigConfig;

  readonly request: UnitRequest;

  readonly run: RigRun;

  readonly deps: UnitRunDeps;
}

// The unit lane's command is built from the lane table, so a lane that the table lists never
// reaches the unit run. A run on an agent host bails at its first failure, so the runs after a
// failed one stay unstarted; elsewhere every run goes ahead, so the output shows every failure.
async function runTestRuns(
  testRuns: readonly TestRun[],
  e2eDirs: readonly string[],
  ctx: TestRunsContext,
): Promise<number> {
  const unitLane = ctx.config.lanes.find((lane) => lane.name === 'unit');

  if (unitLane === undefined) {
    throw new Error('the rig config holds no unit lane');
  }

  const testMemory = buildTestMemoryRun(unitLane);
  let exitCode = 0;

  for (const testRun of testRuns) {
    const unitCommand = buildUnitCommand(ctx.config, {
      e2eDirs,
      workerCount: ctx.request.workerCount,
      testRun,
      flags: [
        ...testMemory.args,
        ...ctx.request.flags,
        ...pickBailArgs(ctx.request.flags, ctx.run.environment),
      ],
    });

    const runExitCode = await ctx.deps.runCommand(
      buildDietCommand(ctx.deps.dietScript, unitLane.memory, unitCommand),
      {
        cwd: join(ctx.run.repoRoot, testRun.folder),
        environment: { ...ctx.run.environment, ...testMemory.environment },
        signal: ctx.run.signal,
      },
    );

    exitCode = exitCode === 0 ? runExitCode : exitCode;

    const hasBailed = runExitCode !== 0 && isBailRun(ctx.request.flags, ctx.run.environment);

    if (ctx.run.signal.aborted || hasBailed) {
      break;
    }
  }

  return exitCode;
}
