import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeStepOutputs } from '../../../packages/chex/src/output/write-step-outputs.ts';
import { isRecord } from '../../../packages/std/src/guards/is-record.ts';
import { maxFileLength, maxFindings, maxRuleIdLength, unsafeCharacter } from './constants.ts';
import { isGitleaksFinding } from './is-gitleaks-finding.ts';
import { isStepOutcome } from './is-step-outcome.ts';
import type { CheckOutcome, CheckResults, DocsResult, GitleaksFinding } from './types.ts';

// GitHub caps one step output at 1 MB, but the pr job passes every output of the checks job to
// pr-gate in one environment variable, and Linux refuses a variable over 128 KB. The results sit in
// that JSON as an escaped string, which at worst doubles its size, so the cap leaves room for that.
const maxResultsBytes = 48 * 1024;
const keptFindingCount = 50;

// The step that writes the results, which has no outcome of its own yet.
const resultsStepID = 'results';

export interface CheckResultsStep {
  readonly env: Readonly<Record<string, string | undefined>>;

  // Returns the text of the file, or null when it does not exist.
  readonly readText: (path: string) => Promise<string | null>;

  readonly appendOutput: (path: string, text: string) => Promise<void>;

  readonly writeOutput: (text: string) => void;
}

// Writes the `results` step output from the job's steps and the gitleaks report. Returns the
// step's exit code.
export async function writeCheckResults(step: Readonly<CheckResultsStep>): Promise<number> {
  const outputPath = step.env['GITHUB_OUTPUT'] ?? '';
  const runnerTemp = step.env['RUNNER_TEMP'] ?? '';

  if (outputPath === '' || runnerTemp === '') {
    step.writeOutput('::error::the results step needs GITHUB_OUTPUT and RUNNER_TEMP\n');

    return 1;
  }

  const steps = parseJSON(step.env['STEPS'] ?? '');

  const report = await step.readText(join(runnerTemp, 'gitleaks.json'));

  const parsedReport = report === null ? [] : parseJSON(report);
  const results = buildCheckResults(steps, parsedReport);

  await writeStepOutputs({ appendText: step.appendOutput }, outputPath, {
    results: JSON.stringify(results),
  });

  return 0;
}

function parseJSON(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);

    return parsed;
  } catch {
    return null;
  }
}

// Returns the results, cut down to fit the limit: the checks and the count of findings stay, and
// the findings are the most the parser accepts, then the first 50, then none.
export function buildCheckResults(steps: unknown, report: unknown): CheckResults {
  const checks = collectCheckOutcomes(steps);
  const findings = collectFindings(report);

  const buildResults = (keptCount: number): CheckResults => ({
    version: 1,
    checks,
    docs: pickDocsResult(checks),
    gitleaksCount: findings.length,
    gitleaks: findings.slice(0, keptCount),
  });

  const keptCount =
    [maxFindings, keptFindingCount].find(
      (count) => measureBytes(buildResults(count)) <= maxResultsBytes,
    ) ?? 0;

  return buildResults(keptCount);
}

function measureBytes(results: CheckResults): number {
  return Buffer.byteLength(JSON.stringify(results));
}

function collectCheckOutcomes(steps: unknown): CheckOutcome[] {
  if (!isRecord(steps)) {
    return [];
  }

  return Object.entries(steps).flatMap(([id, state]) => {
    const outcome = isRecord(state) ? state['outcome'] : undefined;

    return id !== resultsStepID && isStepOutcome(outcome) ? [{ id, outcome }] : [];
  });
}

function pickDocsResult(checks: readonly CheckOutcome[]): DocsResult {
  const outcome = checks.find((check) => check.id === 'docs')?.outcome;

  if (outcome === 'success') {
    return 'passed';
  }

  return outcome === 'failure' ? 'failed' : 'not-run';
}

// Copies only the four fields that identify a finding, never the secret or the matched text. It
// makes the file and rule text pass the gate, so a finding the gate would refuse is still reported.
function collectFindings(report: unknown): GitleaksFinding[] {
  if (!Array.isArray(report)) {
    return [];
  }

  return report.flatMap((entry: unknown) => {
    if (!isRecord(entry)) {
      return [];
    }

    const file = entry['File'];
    const ruleId = entry['RuleID'];

    const finding = {
      file: typeof file === 'string' ? toSafeText(file, maxFileLength) : file,
      startLine: entry['StartLine'],
      ruleId: typeof ruleId === 'string' ? toSafeText(ruleId, maxRuleIdLength) : ruleId,
      commit: entry['Commit'],
    };

    return isGitleaksFinding(finding) ? [finding] : [];
  });
}

function toSafeText(text: string, maxLength: number): string {
  const replaced = text.toWellFormed().replaceAll(new RegExp(unsafeCharacter, 'gu'), '?');
  const cut = replaced.slice(0, maxLength);

  return cut.isWellFormed() ? cut : cut.slice(0, -1);
}

if (import.meta.main) {
  process.exitCode = await writeCheckResults({
    env: process.env,
    readText: async (path) => {
      try {
        return await readFile(path, 'utf8');
      } catch {
        return null;
      }
    },
    appendOutput: (path, text) => appendFile(path, text),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
  });
}
