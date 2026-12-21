import { toSettledResult } from '@zgeoff/std';
import { match } from 'ts-pattern';
import type { LaneHooks } from './lane-hooks.ts';

export async function runLaneHooks(testArgs: readonly string[], hooks: LaneHooks): Promise<number> {
  const outcome = await toSettledResult(runStartedLane(testArgs, hooks));

  try {
    await hooks.stop();
  } catch (stopError) {
    throw buildStopFailure(outcome, stopError);
  }

  if (outcome.status === 'rejected') {
    throw outcome.reason;
  }

  return outcome.value;
}

async function runStartedLane(testArgs: readonly string[], hooks: LaneHooks): Promise<number> {
  const started = await hooks.start();

  if (started.kind === 'finish') {
    return started.exitCode;
  }

  return hooks.run(testArgs, started.environment);
}

function buildStopFailure(outcome: PromiseSettledResult<number>, stopError: unknown): unknown {
  return match(outcome)
    .with({ status: 'rejected' }, (rejected) => buildLaneAndStopFailure(rejected.reason, stopError))
    .with({ status: 'fulfilled', value: 0 }, () => stopError)
    .with({ status: 'fulfilled' }, (fulfilled) =>
      buildLaneAndStopFailure(new Error(`the lane exited with code ${fulfilled.value}`), stopError),
    )
    .exhaustive();
}

function buildLaneAndStopFailure(laneError: unknown, stopError: unknown): AggregateError {
  return new AggregateError([laneError, stopError], 'the lane failed, and so did its stop hook');
}
