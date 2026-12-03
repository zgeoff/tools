import { appendFile, readFile } from 'node:fs/promises';

const prGateCall = 'zgeoff/tools/.github/workflows/pr-gate.yml@';

export interface PrGateCallStep {
  readonly env: Readonly<Record<string, string | undefined>>;

  // Rejects when the file is missing.
  readonly readText: (path: string) => Promise<string>;

  readonly appendOutput: (path: string, text: string) => Promise<void>;
}

// Writes `called=true` as a step output when a job of pr.yml uses pr-gate.yml, and `called=false`
// for anything else, a comment that names it or a missing file included. It never fails.
export async function writePrGateCall(step: Readonly<PrGateCallStep>): Promise<number> {
  const outputPath = step.env['GITHUB_OUTPUT'] ?? '';

  const text = await step.readText('.github/workflows/pr.yml').catch(() => '');

  if (outputPath !== '') {
    await step.appendOutput(outputPath, `called=${String(hasPrGateCall(text))}\n`);
  }

  return 0;
}

function hasPrGateCall(text: string): boolean {
  let workflow: unknown;

  try {
    workflow = Bun.YAML.parse(text);
  } catch {
    return false;
  }

  if (typeof workflow !== 'object' || workflow === null || !('jobs' in workflow)) {
    return false;
  }

  const jobs: unknown = workflow.jobs;

  if (typeof jobs !== 'object' || jobs === null) {
    return false;
  }

  return Object.values(jobs).some(
    (job: unknown) =>
      typeof job === 'object' &&
      job !== null &&
      'uses' in job &&
      typeof job.uses === 'string' &&
      job.uses.startsWith(prGateCall),
  );
}

if (import.meta.main) {
  process.exitCode = await writePrGateCall({
    env: process.env,
    readText: (path) => readFile(path, 'utf8'),
    appendOutput: (path, text) => appendFile(path, text),
  });
}
