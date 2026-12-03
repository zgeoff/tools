import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import { parseCheckResults } from '../checks/parse-check-results.ts';

const passingResults = new Set(['success', 'skipped']);
const knownResults = new Set(['success', 'failure', 'cancelled', 'skipped']);

export interface NeedsStep {
  readonly env: Readonly<Record<string, string | undefined>>;

  readonly writeFile: (path: string, text: string) => Promise<void>;

  readonly appendOutput: (path: string, text: string) => Promise<void>;

  readonly writeOutput: (text: string) => void;
}

// Reads the results of the caller's jobs and the checks job's results output, and writes the
// verdict and the results file as step outputs. It never fails: the last step of the job fails on
// the verdict.
export async function readNeeds(step: Readonly<NeedsStep>): Promise<number> {
  const outputPath = step.env['GITHUB_OUTPUT'] ?? '';
  const runnerTemp = step.env['RUNNER_TEMP'] ?? '';
  const jobResults = parseJobResults(step.env['JOB_RESULTS'] ?? '');

  step.writeOutput(formatJobTable(jobResults));

  const verdict = pickVerdict(jobResults);

  const resultsFile = await writeResultsFile(step, runnerTemp, step.env['CHECK_RESULTS'] ?? '');

  const outputs: Record<string, string> = { verdict, 'results-file': resultsFile };

  if (outputPath !== '') {
    await writeStepOutputs({ appendText: step.appendOutput }, outputPath, outputs);
  }

  return 0;
}

// Returns each job's result, or undefined when the text is not a JSON array of strings.
function parseJobResults(text: string): string[] | undefined {
  const parsed = parseJSON(text);

  if (!Array.isArray(parsed)) {
    return undefined;
  }

  return parsed.every((result: unknown): result is string => typeof result === 'string')
    ? parsed
    : undefined;
}

function parseJSON(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);

    return parsed;
  } catch {
    return undefined;
  }
}

// A result is one of GitHub's four words or "(invalid result)", so the table prints no text from
// the pull request.
function formatJobTable(results: readonly string[] | undefined): string {
  if (results === undefined || results.length === 0) {
    return 'The caller passed no job results.\n';
  }

  const lines = results.map(
    (result) => `  ${knownResults.has(result) ? result : '(invalid result)'}`,
  );

  return `Job results:\n${lines.join('\n')}\n`;
}

export type Verdict = 'pass' | 'fail';

function pickVerdict(results: readonly string[] | undefined): Verdict {
  if (results === undefined || results.length === 0) {
    return 'fail';
  }

  return results.every((result) => passingResults.has(result)) ? 'pass' : 'fail';
}

// Returns the path of the results file, or an empty string, with a warning, when the checks job
// wrote no results, wrote invalid ones, or the file could not be written.
async function writeResultsFile(
  step: Readonly<NeedsStep>,
  runnerTemp: string,
  resultsText: string,
): Promise<string> {
  if (resultsText === '') {
    step.writeOutput('::warning::the checks job wrote no results, so the gate has none to post\n');

    return '';
  }

  const results = parseCheckResults(parseJSON(resultsText));

  if (results === undefined) {
    step.writeOutput(
      '::warning::the checks job wrote results that fail the shape check, so the gate ignores them\n',
    );

    return '';
  }

  if (runnerTemp === '') {
    step.writeOutput(
      '::warning::RUNNER_TEMP is empty, so the gate has nowhere to write the results\n',
    );

    return '';
  }

  const path = join(runnerTemp, 'check-results.json');

  try {
    await step.writeFile(path, JSON.stringify(results));
  } catch (error) {
    step.writeOutput(
      `::warning::the gate could not write the results file, so it has none to post: ${error instanceof Error ? error.message : String(error)}\n`,
    );

    return '';
  }

  return path;
}

if (import.meta.main) {
  process.exitCode = await readNeeds({
    env: process.env,
    writeFile: async (path, text) => {
      await mkdir(join(path, '..'), { recursive: true });
      await writeFile(path, text);
    },
    appendOutput: (path, text) => appendFile(path, text),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
