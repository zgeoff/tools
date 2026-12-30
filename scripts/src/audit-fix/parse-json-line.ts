import type { CommandResult } from '../ci/run-command.ts';

// A lifecycle script or a version banner can print before bun's JSON.
export function parseJSONLine(run: CommandResult, command: string): unknown {
  const line = run.stdout
    .split('\n')
    .toReversed()
    .find((candidate) => candidate.startsWith('{'));

  const fail = (problem: string) =>
    new Error(
      `${command} exited ${run.exitCode} and ${problem}.\nbun's stderr:\n${run.stderr}\nbun's stdout:\n${run.stdout}`,
    );

  if (line === undefined) {
    throw fail('printed no JSON');
  }

  try {
    return JSON.parse(line);
  } catch {
    throw fail('printed a line that is not JSON');
  }
}
