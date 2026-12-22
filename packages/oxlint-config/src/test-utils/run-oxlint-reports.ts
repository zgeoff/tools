import { isRecord } from '@zgeoff/std';
import { readSourcePaths } from './read-source-paths.ts';
import { runOxlint } from './run-oxlint.ts';

// Lints every source file of the directory in one oxlint run, and maps each to its reports, as
// `plugin(rule): message`. The reports are sorted, and a file with none maps to an empty
// list.
export async function runOxlintReports(
  directory: string,
  args: readonly string[],
): Promise<Record<string, string[]>> {
  const run = await runOxlint([...args, '--format=json', '.'], directory);
  const paths = await readSourcePaths(directory, '.');

  const output: unknown = JSON.parse(run.stdout);
  const diagnostics: unknown = isRecord(output) ? output['diagnostics'] : null;

  if (!isRecord(output) || !Array.isArray(diagnostics)) {
    throw new TypeError(`oxlint printed no diagnostics list: ${run.stdout}`);
  }

  // a file that oxlint skipped would read as a file with no reports
  if (output['number_of_files'] !== paths.length) {
    throw new Error(`oxlint linted ${String(output['number_of_files'])} of ${paths.length} files`);
  }

  const reports: Record<string, string[]> = Object.fromEntries(paths.map((path) => [path, []]));

  for (const diagnostic of diagnostics) {
    const [filename, report] = toFileReport(diagnostic);

    (reports[filename] ??= []).push(report);
  }

  return Object.fromEntries(
    Object.entries(reports).map(([path, found]) => [path, found.toSorted()]),
  );
}

function toFileReport(diagnostic: unknown): [filename: string, report: string] {
  if (
    !isRecord(diagnostic) ||
    typeof diagnostic['filename'] !== 'string' ||
    typeof diagnostic['message'] !== 'string'
  ) {
    throw new TypeError(
      `oxlint printed a diagnostic of an unknown shape: ${JSON.stringify(diagnostic)}`,
    );
  }

  // oxlint gives no code for an unused disable directive, or for a rule that throws
  const code = typeof diagnostic['code'] === 'string' ? `${diagnostic['code']}: ` : '';

  return [diagnostic['filename'], `${code}${diagnostic['message']}`];
}
