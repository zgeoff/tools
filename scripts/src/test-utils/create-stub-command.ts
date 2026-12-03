import { chmod, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface StubCommandAnswer {
  // The text that a call's arguments, joined with spaces, must contain.
  readonly contains: string;

  readonly stdout: string;
}

export interface StubCommand {
  // The folder that holds the stub, to put on a PATH.
  readonly directory: string;

  // The arguments of each call, joined with spaces.
  readonly readCalls: () => Promise<string[]>;
}

// Writes a program named `name` into the folder. It records each call, prints the stdout of the
// first answer whose text the call's arguments contain, and prints nothing for any other call.
export async function createStubCommand(
  directory: string,
  name: string,
  answers: readonly StubCommandAnswer[],
): Promise<StubCommand> {
  const callsPath = join(directory, `${name}.calls`);

  await writeFile(callsPath, '');

  const cases: string[] = [];

  for (const [index, answer] of answers.entries()) {
    await writeFile(join(directory, `${name}.answer-${index}`), answer.stdout);
    await writeFile(join(directory, `${name}.match-${index}`), answer.contains);

    cases.push(
      `printf '%s' "$calls_line" | grep -qF -f "$dir/${name}.match-${index}" && { cat "$dir/${name}.answer-${index}"; exit 0; }`,
    );
  }

  const script = [
    '#!/bin/sh',
    'dir=$(dirname "$0")',
    'calls_line="$*"',
    `printf '%s\\n' "$calls_line" >> "${callsPath}"`,
    ...cases,
    'exit 0',
    '',
  ].join('\n');

  const programPath = join(directory, name);

  await writeFile(programPath, script);
  await chmod(programPath, 0o755);

  return {
    directory,
    readCalls: async () => {
      const log = await readFile(callsPath, 'utf8');

      return log.split('\n').filter((line) => line !== '');
    },
  };
}
