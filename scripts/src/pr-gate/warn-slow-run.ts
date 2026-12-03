import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { buildCriticalPathMinutes } from './build-critical-path-minutes.ts';
import type { RunJob } from './build-critical-path-minutes.ts';

const limitMinutes = 5;

export interface SlowRunWarning {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  readonly runCommand: RunCommand;

  readonly writeOutput: (text: string) => void;
}

// Warns when the longest chain of the run's jobs ran past 5 minutes. Any error prints a notice,
// and the step still passes.
export async function warnSlowRun(warning: Readonly<SlowRunWarning>): Promise<number> {
  try {
    const minutes = await measureRun(warning);

    if (minutes > limitMinutes) {
      warning.writeOutput(
        `::warning::The pull request's jobs took ${minutes.toFixed(1)} minutes end to end, over ${limitMinutes}. Find the longest job chain and shorten it.\n`,
      );
    }
  } catch (error) {
    warning.writeOutput(
      `::notice::The slow-run check could not measure the run: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }

  return 0;
}

async function measureRun(warning: Readonly<SlowRunWarning>): Promise<number> {
  const env = warning.env;
  const repo = env['REPO'] ?? '';
  const runID = env['RUN_ID'] ?? '';
  const attempt = env['RUN_ATTEMPT'] ?? '';
  const commit = env['GITHUB_WORKFLOW_SHA'] ?? env['GITHUB_SHA'] ?? '';
  const workflowPath = readWorkflowPath(env['WORKFLOW_REF'] ?? '', repo);
  const options = { cwd: warning.cwd, env };

  if (
    repo === '' ||
    runID === '' ||
    attempt === '' ||
    commit === '' ||
    workflowPath === undefined
  ) {
    throw new Error('REPO, RUN_ID, RUN_ATTEMPT, WORKFLOW_REF and a commit are required');
  }

  const listed = await runCheckedCommand(
    warning.runCommand,
    [
      'gh',
      'api',
      '--paginate',
      `repos/${repo}/actions/runs/${runID}/attempts/${attempt}/jobs`,
      '--jq',
      '.jobs[] | @json',
    ],
    options,
  );

  // The workflow file is data: the step parses it and never runs it.
  const file = await runCheckedCommand(
    warning.runCommand,
    [
      'gh',
      'api',
      '-H',
      'Accept: application/vnd.github.raw+json',
      `repos/${repo}/contents/${encodeURI(workflowPath)}?ref=${encodeURIComponent(commit)}`,
    ],
    options,
  );

  return buildCriticalPathMinutes(Bun.YAML.parse(file.stdout), collectRunJobs(listed.stdout));
}

// WORKFLOW_REF reads `owner/repo/path/to/workflow.yml@ref`.
function readWorkflowPath(workflowRef: string, repo: string): string | undefined {
  const prefix = `${repo}/`;
  const atIndex = workflowRef.indexOf('@');

  if (repo === '' || !workflowRef.startsWith(prefix) || atIndex === -1) {
    return undefined;
  }

  return workflowRef.slice(prefix.length, atIndex);
}

function collectRunJobs(text: string): RunJob[] {
  return text
    .split('\n')
    .filter((line) => line !== '')
    .flatMap((line) => {
      const job: unknown = JSON.parse(line);

      if (!isRecord(job)) {
        return [];
      }

      const startedAtMs =
        typeof job['started_at'] === 'string' ? Date.parse(job['started_at']) : Number.NaN;

      const completedAtMs =
        typeof job['completed_at'] === 'string' ? Date.parse(job['completed_at']) : Number.NaN;

      return typeof job['name'] === 'string' &&
        !Number.isNaN(startedAtMs) &&
        !Number.isNaN(completedAtMs)
        ? [{ name: job['name'], startedAtMs, completedAtMs }]
        : [];
    });
}

if (import.meta.main) {
  process.exitCode = await warnSlowRun({
    cwd: process.cwd(),
    env: process.env,
    runCommand,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
