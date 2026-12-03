import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tickPrBodyChex } from '../../../packages/chex/src/pr-body/tick-pr-body-chex.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { probeMovedHead } from './probe-moved-head.ts';
import { readResultsFile } from './read-results-file.ts';

export interface DocsBoxTick {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly readText: (path: string) => Promise<string>;

  readonly writeText: (path: string, text: string) => Promise<void>;

  readonly writeOutput: (text: string) => void;
}

// Ticks the chex box of the pull request's Checks section when the docs checks passed, and unticks
// it when they failed, and then fails so the run shows why. It reads the body from the API now,
// since the author may have edited it.
export async function tickDocsBox(tick: Readonly<DocsBoxTick>): Promise<number> {
  const results = await readResultsFile(tick.env['RESULTS_FILE'] ?? '', tick.readText);

  if (results === undefined || results.docs === 'not-run') {
    return 0;
  }

  await writeDocsBox(tick, results.docs === 'passed');

  if (results.docs === 'failed') {
    tick.writeOutput(
      '::error::The docs checks failed, so the chex box is unticked. Fix what the Check docs step lists.\n',
    );

    return 1;
  }

  return 0;
}

// Writes the body back only when the text changed and the pull request's head is still the run's
// commit, which it checks before the read and again before the write.
async function writeDocsBox(tick: Readonly<DocsBoxTick>, isPassed: boolean): Promise<void> {
  const movedMessage =
    'The pull request head moved past this run, so the docs box is left as it is.\n';

  const isMovedBeforeRead = await probeMovedHead(tick);

  if (isMovedBeforeRead) {
    tick.writeOutput(movedMessage);

    return;
  }

  const repo = tick.env['REPO'] ?? '';
  const prNumber = tick.env['PR_NUMBER'] ?? '';
  const runnerTemp = tick.env['RUNNER_TEMP'] ?? '';
  const options = { cwd: tick.cwd, env: tick.env };

  const read = await runCheckedCommand(
    tick.runCommand,
    ['gh', 'api', `repos/${repo}/pulls/${prNumber}`, '--jq', '.body // "" | @json'],
    options,
  );

  const body: unknown = JSON.parse(read.stdout);

  if (typeof body !== 'string') {
    return;
  }

  const ticked = tickPrBodyChex(body, isPassed);

  if (ticked === body) {
    return;
  }

  const isMovedBeforeWrite = await probeMovedHead(tick);

  if (isMovedBeforeWrite) {
    tick.writeOutput(movedMessage);

    return;
  }

  const bodyPath = join(runnerTemp, 'body-after.md');

  await tick.writeText(bodyPath, ticked);

  await runCheckedCommand(
    tick.runCommand,
    ['gh', 'pr', 'edit', prNumber, '--repo', repo, '--body-file', bodyPath],
    options,
  );
}

if (import.meta.main) {
  process.exitCode = await tickDocsBox({
    cwd: process.cwd(),
    env: process.env,
    runCommand,
    readText: (path) => readFile(path, 'utf8'),
    writeText: (path, text) => writeFile(path, text),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
