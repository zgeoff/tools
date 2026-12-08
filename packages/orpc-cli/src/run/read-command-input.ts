import { readFlagInput } from '@zgeoff/gunshi-schema';
import type { FieldFlag, FlagIssue, GunshiFlags, ParsedFlags } from '@zgeoff/gunshi-schema';
import { match } from 'ts-pattern';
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

  const source = isGiven('input') ? 'input' : 'input-file';
  const leaveOut = `Leave it out. --${source} holds the whole input.`;

  const flagProblems = await readFlagInput({ args: command.flags.args, fields: [] }, parsed, {
    readTextFile,
  });

  const issues: readonly FlagIssue[] = [
    ...(isGiven('input') && isGiven('input-file')
      ? [{ flag: 'input', message: 'Give it or --input-file, not both.' }]
      : []),
    ...command.flags.fields
      .filter((field) => field.positional && isGiven(field.flag))
      .map((field) => ({ flag: field.flag, message: leaveOut })),
    ...collectTypedFieldFlags(command.flags.fields, parsed.tokens).map((flag) => ({
      flag,
      message: leaveOut,
    })),
    ...parsed.rest.map((word) => ({
      message: `Leave out \`${word}\`. --${source} holds the whole input.`,
    })),
    ...match(flagProblems)
      .with({ kind: 'usage' }, (usage) => usage.issues)
      .with({ kind: 'ok' }, () => [])
      .exhaustive(),
  ];

  if (issues.length > 0) {
    return buildUsageResult(issues, command.flags.fields);
  }

  const given = parsed.values[source];
  const value = typeof given === 'string' ? given : '';
  const text = isGiven('input') ? value : await readOptionalFile(value, readTextFile);

  if (text === undefined) {
    return buildUsageResult(
      [{ flag: source, message: `Can't read the file ${value}.` }],
      command.flags.fields,
    );
  }

  try {
    const input: unknown = JSON.parse(text);

    return { kind: 'ok', input };
  } catch {
    const holder = isGiven('input') ? 'It' : 'The file';

    return buildUsageResult(
      [{ flag: source, message: `${holder} holds no JSON.` }],
      command.flags.fields,
    );
  }
}

// Each use of a field's flag before `--`, as the caller typed it and without its dashes.
function collectTypedFieldFlags(
  fields: readonly FieldFlag[],
  tokens: ParsedFlags['tokens'],
): readonly string[] {
  const names = new Set(
    fields.flatMap((field) => {
      if (field.positional) {
        return [];
      }

      const negated = field.type === 'boolean' ? [`--no-${field.flag}`] : [];
      const short = field.short === undefined ? [] : [`-${field.short}`];
      const file = field.fromFile ? [`--${field.flag}-file`] : [];

      return [`--${field.flag}`, negated, short, file].flat();
    }),
  );

  const terminator = tokens.findIndex((token) => token.kind === 'option-terminator');
  const typed = terminator === -1 ? tokens : tokens.slice(0, terminator);

  const given = typed.flatMap((token) =>
    token.kind === 'option' && token.rawName !== undefined && names.has(token.rawName)
      ? [token.rawName.replace(/^-+/v, '')]
      : [],
  );

  return [...new Set(given)];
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
