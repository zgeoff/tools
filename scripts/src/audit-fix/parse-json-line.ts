import type { CommandResult } from '../ci/run-command.ts';

// A lifecycle script or a version banner can print before bun's JSON.
export function parseJSONLine(run: CommandResult, command: string): unknown {
  const line = run.stdout
    .split('\n')
    .toReversed()
    .find((candidate) => candidate.startsWith('{'));

  if (line === undefined) {
    throw new Error(
      `${command} exited ${run.exitCode} and printed no JSON.\nbun's stderr:\n${run.stderr}\nbun's stdout:\n${run.stdout}`,
    );
  }

  return JSON.parse(line);
}
