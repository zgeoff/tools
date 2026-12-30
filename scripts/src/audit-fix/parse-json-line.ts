import type { CommandResult } from '../ci/run-command.ts';

// A lifecycle script or a version banner can print before bun's JSON. Any failure, of the JSON or
// of the parser that reads it, carries bun's exit code and stderr.
export function parseJSONLine<T>(
  run: CommandResult,
  command: string,
  parse: (value: unknown) => T,
): T {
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
    return parse(JSON.parse(line));
  } catch (error) {
    throw fail(`printed JSON that audit-fix can't read (${String(error)})`);
  }
}
