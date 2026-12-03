import { isRecord } from '../../../packages/std/src/guards/is-record.ts';

export interface RunJob {
  readonly name: string;

  readonly startedAtMs: number;

  readonly completedAtMs: number;
}

// Returns the minutes of the longest chain of the caller's jobs, each weighted by how long it ran.
// A job that calls a reusable workflow, or runs a matrix, owns the run jobs named `label / ...` or
// `label (...)`, and takes the time that one of them ran, with no gaps.
export function buildCriticalPathMinutes(workflow: unknown, runJobs: readonly RunJob[]): number {
  const jobs = collectWorkflowJobs(workflow);

  const durations = new Map<string, number>();

  for (const [id, job] of jobs) {
    const owned = runJobs.filter(
      (runJob) =>
        runJob.name === job.label ||
        runJob.name.startsWith(`${job.label} / `) ||
        runJob.name.startsWith(`${job.label} (`),
    );

    if (owned.length > 0) {
      durations.set(id, measureRanMs(owned));
    }
  }

  const longestMs = new Map<string, number>();

  const measure = (id: string, visiting: ReadonlySet<string>): number => {
    const known = longestMs.get(id);

    if (known !== undefined) {
      return known;
    }

    if (visiting.has(id)) {
      return 0;
    }

    const next = new Set(visiting).add(id);

    const needs = jobs.get(id)?.needs ?? [];
    const before = Math.max(0, ...needs.map((need) => measure(need, next)));
    const total = before + (durations.get(id) ?? 0);

    longestMs.set(id, total);

    return total;
  };

  const totalMs = Math.max(0, ...[...jobs.keys()].map((id) => measure(id, new Set())));

  return totalMs / 60_000;
}

interface WorkflowJob {
  readonly label: string;

  readonly needs: readonly string[];
}

function collectWorkflowJobs(workflow: unknown): Map<string, WorkflowJob> {
  const jobs = new Map<string, WorkflowJob>();

  const declared = isRecord(workflow) ? workflow['jobs'] : undefined;

  if (!isRecord(declared)) {
    return jobs;
  }

  for (const [id, job] of Object.entries(declared)) {
    if (!isRecord(job)) {
      continue;
    }

    const name = job['name'];
    const needs = job['needs'];

    jobs.set(id, {
      label: typeof name === 'string' ? name : id,
      needs: collectNeeds(needs),
    });
  }

  return jobs;
}

function collectNeeds(needs: unknown): string[] {
  if (typeof needs === 'string') {
    return [needs];
  }

  return Array.isArray(needs)
    ? needs.filter((need: unknown): need is string => typeof need === 'string')
    : [];
}

// Returns the milliseconds in which at least one of the jobs ran.
function measureRanMs(runJobs: readonly RunJob[]): number {
  const sorted = runJobs.toSorted((first, second) => first.startedAtMs - second.startedAtMs);
  let ranMs = 0;
  let coveredUntilMs = Number.NEGATIVE_INFINITY;

  for (const runJob of sorted) {
    const startMs = Math.max(runJob.startedAtMs, coveredUntilMs);

    if (runJob.completedAtMs > startMs) {
      ranMs += runJob.completedAtMs - startMs;
      coveredUntilMs = runJob.completedAtMs;
    }
  }

  return ranMs;
}
