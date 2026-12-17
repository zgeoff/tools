import { afterEach, beforeEach, onTestFinished } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { match } from 'ts-pattern';
import { TEST_MEMORY_LANE_VARIABLE, TEST_MEMORY_LIMIT_VARIABLE } from './constants.ts';
import type { MemoryStatus } from './parse-memory-status.ts';
import { parseMemoryStatus } from './parse-memory-status.ts';
import { parseTestMemorySettings } from './parse-test-memory-settings.ts';
import { pickTestMemoryOutcome } from './pick-test-memory-outcome.ts';

// Writing 5 to clear_refs resets the process's peak memory mark (VmHWM) to its current memory, so
// each test's peak is its own.
const clearRefsPath = '/proc/self/clear_refs';
const statusPath = '/proc/self/status';
const settings = parseTestMemorySettings(process.env);

if (settings === null) {
  throw new Error(
    `rig: the test memory preload needs ${TEST_MEMORY_LIMIT_VARIABLE} and ${TEST_MEMORY_LANE_VARIABLE}, which rig sets; run the tests with rig`,
  );
}

if (probePeakReset()) {
  const state = { startBytes: 0 };

  beforeEach(() => {
    writeFileSync(clearRefsPath, '5');

    state.startBytes = readMemoryStatus().rssBytes;
  });

  afterEach(() => {
    const outcome = pickTestMemoryOutcome({
      lane: settings.lane,
      limitBytes: settings.limitBytes,
      startBytes: state.startBytes,
      peakBytes: readMemoryStatus().peakBytes,
    });

    match(outcome)
      .with({ kind: 'within' }, () => {})
      .with({ kind: 'warning' }, (warning) => {
        // GitHub lists a `::warning::` line on the run's summary, where a log line would go unread
        const line =
          process.env['GITHUB_ACTIONS'] === 'true'
            ? `::warning title=rig test memory::${warning.message}\n`
            : `rig: ${warning.message}\n`;

        process.stderr.write(line);
      })
      .with({ kind: 'failure' }, (failure) => {
        // Bun skips a test's own onTestFinished callbacks when a preload afterEach throws, so the
        // failure is raised from the last one to run.
        onTestFinished(() => {
          throw new Error(failure.message);
        });
      })
      .exhaustive();
  });
}

// rig itself warns once per run when the write fails, so each test process skips the check quietly.
function probePeakReset(): boolean {
  try {
    writeFileSync(clearRefsPath, '5');
  } catch {
    return false;
  }

  return true;
}

function readMemoryStatus(): MemoryStatus {
  const status = parseMemoryStatus(readFileSync(statusPath, 'utf8'));

  if (status === null) {
    throw new Error(`rig: ${statusPath} holds no VmRSS or VmHWM line`);
  }

  return status;
}
