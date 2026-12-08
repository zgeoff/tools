import type { FieldFlag } from '@zgeoff/gunshi-schema';
import { match } from 'ts-pattern';
import type { CommandResult, ExitCode } from '../types.ts';
import { formatHumanUsage } from './format-human-usage.ts';
import { formatHuman } from './format-human.ts';

export interface FormattedResult {
  exitCode: ExitCode;
  stdout: string;
  stderr: string;
}

// `fields` tell a positional from a flag in a usage error printed for a person.
export function formatResult(
  result: CommandResult,
  human: boolean,
  fields: readonly Pick<FieldFlag, 'flag' | 'positional'>[],
): FormattedResult {
  return match(result)
    .returnType<FormattedResult>()
    .with({ kind: 'ok' }, (ok) => {
      const text = human && ok.human !== undefined ? ok.human : formatOutput(ok.output, human);

      return text === undefined
        ? formatFailure({ kind: 'bug', message: 'The output of the command has no JSON form.' })
        : { exitCode: 0, stdout: text.endsWith('\n') ? text : `${text}\n`, stderr: '' };
    })
    .with({ kind: 'usage' }, (usage) =>
      human
        ? { exitCode: 2, stdout: '', stderr: `${formatHumanUsage(usage, fields)}\n` }
        : formatFailure(usage),
    )
    .with({ kind: 'refused' }, { kind: 'unavailable' }, { kind: 'bug' }, (failure) =>
      formatFailure(failure),
    )
    .exhaustive();
}

function formatOutput(output: unknown, human: boolean): string | undefined {
  try {
    return human ? formatHuman(output) : formatJSON(output ?? null);
  } catch {
    return undefined;
  }
}

// `JSON.stringify` throws for a `BigInt` and for a value that holds itself, and gives no text for
// a function or a symbol.
function formatJSON(value: unknown): string | undefined {
  const text: string | undefined = JSON.stringify(value);

  return text === undefined ? undefined : toOneLine(text);
}

// `JSON.stringify` leaves three characters that end a line as they are, and each has an escape.
function toOneLine(json: string): string {
  return json
    .replaceAll('\u0085', String.raw`\u0085`)
    .replaceAll('\u2028', String.raw`\u2028`)
    .replaceAll('\u2029', String.raw`\u2029`);
}

type Failure = Exclude<CommandResult, { kind: 'ok' }>;

function formatFailure(result: Failure): FormattedResult {
  const failure = match(result)
    .returnType<{ exitCode: ExitCode; error: Record<string, unknown> }>()
    .with({ kind: 'refused' }, (refused) => ({
      exitCode: 1,
      error: {
        kind: refused.kind,
        code: refused.code,
        message: refused.message,
        ...(refused.data === undefined ? {} : { data: refused.data }),
      },
    }))
    .with({ kind: 'usage' }, (usage) => ({
      exitCode: 2,
      error: {
        kind: usage.kind,
        message: usage.message,
        ...(usage.issues === undefined ? {} : { issues: usage.issues }),
      },
    }))
    .with({ kind: 'unavailable' }, (unavailable) => ({
      exitCode: 3,
      error: { kind: unavailable.kind, message: unavailable.message },
    }))
    .with({ kind: 'bug' }, (bug) => ({
      exitCode: 4,
      error: { kind: bug.kind, message: bug.message },
    }))
    .exhaustive();

  return {
    exitCode: failure.exitCode,
    stdout: '',
    stderr: `${formatError(failure.error)}\n`,
  };
}

// A `toJSON` can give the data a JSON form on its own and none under its key, so the data is tried
// in the line that is written, and a line that fails is written without it.
function formatError(error: Record<string, unknown>): string {
  try {
    return toOneLine(JSON.stringify({ error }));
  } catch {
    const { data: _, ...rest } = error;

    return toOneLine(JSON.stringify({ error: rest }));
  }
}
