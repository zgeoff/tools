import { readFlagInput } from '@zgeoff/gunshi-schema';
import type { GunshiFlags, ParsedFlags } from '@zgeoff/gunshi-schema';
import { buildUsageResult } from '../result/build-usage-result.ts';
import type { CLIIO, InputKind, UsageResult } from '../types.ts';

export type CommandInput = { kind: 'ok'; input: unknown } | UsageResult;

export interface InputCommand {
  inputKind: InputKind;

  // The field flags with the reserved flags beside them.
  flags: GunshiFlags;
}

// The whole input from `--input` or `--input-file`, or the input the field flags spell out.
export async function readCommandInput(
  command: InputCommand,
  parsed: ParsedFlags,
  readTextFile: CLIIO['readTextFile'],
): Promise<CommandInput> {
  const isGiven = (flag: string) => parsed.explicit[flag] === true;

  if (!isGiven('input') && !isGiven('input-file')) {
    const fromFlags = await readFlagInput(command.flags, parsed, { readTextFile });

    return fromFlags.kind === 'ok' && command.inputKind !== 'object'
      ? { kind: 'ok', input: undefined }
      : fromFlags;
  }

  if (isGiven('input') && isGiven('input-file')) {
    return buildUsageResult([{ flag: 'input', message: 'Give it or --input-file, not both.' }]);
  }

  const source = isGiven('input') ? 'input' : 'input-file';

  const fields = command.flags.fields.flatMap((field) => [
    ...(isGiven(field.flag) ? [field.flag] : []),
    ...(field.fromFile && isGiven(`${field.flag}-file`) ? [`${field.flag}-file`] : []),
  ]);

  if (fields.length > 0 || parsed.rest.length > 0) {
    return buildUsageResult([
      ...fields.map((flag) => ({
        flag,
        message: `Leave it out. --${source} holds the whole input.`,
      })),
      ...parsed.rest.map((word) => ({
        message: `Leave out \`${word}\`. --${source} holds the whole input.`,
      })),
    ]);
  }

  const problem = await readFlagInput({ args: command.flags.args, fields: [] }, parsed, {
    readTextFile,
  });

  if (problem.kind === 'usage') {
    return problem;
  }

  const given = parsed.values[source];
  const value = typeof given === 'string' ? given : '';
  const text = isGiven('input') ? value : await readOptionalFile(value, readTextFile);

  if (text === undefined) {
    return buildUsageResult([{ flag: source, message: `Can't read the file ${value}.` }]);
  }

  try {
    const input: unknown = JSON.parse(text);

    return { kind: 'ok', input };
  } catch {
    const holder = isGiven('input') ? 'It' : 'The file';

    return buildUsageResult([{ flag: source, message: `${holder} holds no JSON.` }]);
  }
}

async function readOptionalFile(
  path: string,
  readTextFile: CLIIO['readTextFile'],
): Promise<string | undefined> {
  try {
    return await readTextFile(path);
  } catch {
    return undefined;
  }
}
