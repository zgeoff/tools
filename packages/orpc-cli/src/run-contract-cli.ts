import type { AnyContractRouter } from '@orpc/contract';
import { readFlagInput } from '@zgeoff/gunshi-schema';
import type { FieldFlag } from '@zgeoff/gunshi-schema';
import { cli, isCommandNotFoundError } from 'gunshi';
import type { CommandContext } from 'gunshi';
import { match } from 'ts-pattern';
import { buildCLIPlan } from './plan/build-cli-plan.ts';
import { buildErrorResult } from './result/build-error-result.ts';
import { buildUsageResult } from './result/build-usage-result.ts';
import { formatResult } from './result/format-result.ts';
import { isConnectionError } from './result/is-connection-error.ts';
import { buildEntryCommand } from './run/build-entry-command.ts';
import type { LeafCommand } from './run/build-entry-command.ts';
import { findValuedBuiltInFlag } from './run/find-valued-built-in-flag.ts';
import { readCommandInput } from './run/read-command-input.ts';
import { runProcedure } from './run/run-procedure.ts';
import type {
  CommandResult,
  ContractCLIOptions,
  ExitCode,
  PlannedCommand,
  RunOptions,
} from './types.ts';

// Runs one command line, writes its result through `io`, and returns the exit code. Throws only
// on a config that gives no working CLI.
export async function runContractCLI<TContract extends AnyContractRouter>(
  options: ContractCLIOptions<TContract>,
): Promise<ExitCode> {
  const exitCode = await runPlannedCLI(options);

  return exitCode;
}

type UsageFields = readonly Pick<FieldFlag, 'flag' | 'positional'>[];

interface Outcome {
  result: CommandResult;
  human: boolean;

  // The command's fields, so a usage error printed for a person shows a positional as `<name>`.
  fields: UsageFields;
}

// The flags gunshi adds to every command, which the checks of the typed flags must know too.
const builtInArgs = {
  help: { type: 'boolean', short: 'h' },
  version: { type: 'boolean', short: 'v' },
} as const;

const reservedArgs = {
  input: { type: 'string', metavar: 'json', description: 'The whole input as JSON' },
  'input-file': { type: 'string', metavar: 'path', description: 'Read --input from this file' },
  human: { type: 'boolean', description: 'Print readable text in place of JSON' },
} as const;

const wholeInputFlags = ['input', 'input-file'];

async function runPlannedCLI<TClient>(options: RunOptions<TClient>): Promise<ExitCode> {
  const plan = buildCLIPlan(options);
  const isUnreachable = options.isConnectionError ?? isConnectionError;
  const outcomes: Outcome[] = [];

  const runCommand = async (
    command: PlannedCommand<TClient>,
    args: LeafCommand<TClient>['args'],
    context: Parameters<LeafCommand<TClient>['run']>[0],
  ): Promise<CommandResult> => {
    const flags = { args: { ...builtInArgs, ...args }, fields: [] };

    if (command.kind === 'extra') {
      const problem = await readFlagInput(flags, context, {
        readTextFile: options.io.readTextFile,
      });

      if (problem.kind === 'usage') {
        return buildUsageResult(problem.issues, toPositionalFields(args));
      }

      const extraResult = await command.command.run({
        values: context.values,
        positionals: context.positionals.slice(command.words.length),
        client: options.client,
        readTextFile: options.io.readTextFile,
      });

      return extraResult;
    }

    const input = await readCommandInput(
      { inputKind: command.inputKind, flags: { ...flags, fields: command.flags.fields } },
      context,
      options.io.readTextFile,
    );

    if (input.kind === 'usage') {
      return input;
    }

    const output = await runProcedure(options.client, command.path, input.input);

    const format: unknown = command.override?.human;
    const isHuman = context.values['human'] === true;

    return {
      kind: 'ok',
      output,
      ...(isHuman && isFormatter(format) ? { human: format(output) } : {}),
    };
  };

  const leaves = plan.commands.map((command): LeafCommand<TClient> => {
    const args =
      command.kind === 'extra'
        ? { ...command.command.args, human: reservedArgs.human }
        : { ...command.flags.args, ...reservedArgs };

    return {
      command,
      description: command.kind === 'extra' ? command.command.description : command.description,
      args,
      run: async (context) => {
        const human = context.values['human'] === true;
        const fields = command.kind === 'extra' ? toPositionalFields(args) : command.flags.fields;

        try {
          outcomes.push({ result: await runCommand(command, args, context), human, fields });
        } catch (error) {
          const result = match(command)
            .with({ kind: 'generated' }, (generated) =>
              buildErrorResult(
                error,
                isUnreachable,
                generated.flags.fields,
                wholeInputFlags.find((flag) => context.explicit[flag] === true),
              ),
            )
            .with({ kind: 'extra' }, () => buildErrorResult(error, isUnreachable, []))
            .exhaustive();

          outcomes.push({ result, human, fields });
        }
      },
    };
  });

  // gunshi asks an entry with no command for a `run`, and prints its usage for `--help`.
  const argv = leaves.length === 0 && options.argv.length === 0 ? ['--help'] : options.argv;
  const valued = findValuedBuiltInFlag(argv);

  // gunshi runs no command for these answers, and parses `--human` only for a command it found, so
  // the flag is read from the words before `--`.
  const terminator = argv.indexOf('--');
  const human = (terminator === -1 ? argv : argv.slice(0, terminator)).includes('--human');

  // gunshi runs no command whose line it refuses, and hands the refusal to this hook with the
  // parsed line of the command it found. An unknown command has no flags to read.
  const readRefusal = async (context: Readonly<CommandContext>, error: Error): Promise<void> => {
    if (!(error instanceof AggregateError) || error.errors.some(isCommandNotFoundError)) {
      return;
    }

    const words = context.commandPath.join(' ');
    const command = plan.commands.find((candidate) => candidate.words.join(' ') === words);

    const parsed = {
      tokens: context.tokens,
      values: context.values,
      explicit: context.explicit,
      rest: context.rest,
      validationError: error,
    };

    const input = await match(command)
      .with({ kind: 'generated' }, (generated) =>
        readCommandInput(
          {
            inputKind: generated.inputKind,
            flags: { args: context.args, fields: generated.flags.fields },
          },
          parsed,
          options.io.readTextFile,
        ),
      )
      .with({ kind: 'extra' }, undefined, () =>
        readFlagInput({ args: context.args, fields: [] }, parsed, {
          readTextFile: options.io.readTextFile,
        }),
      )
      .exhaustive();

    const fields = match(command)
      .returnType<UsageFields>()
      .with({ kind: 'generated' }, (generated) => generated.flags.fields)
      .with({ kind: 'extra' }, undefined, () => toPositionalFields(context.args))
      .exhaustive();

    const result = match(input)
      .returnType<CommandResult>()
      .with({ kind: 'usage' }, (usage) => buildUsageResult(usage.issues ?? [], fields))
      .with({ kind: 'ok' }, () => ({ kind: 'bug', message: error.message }))
      .exhaustive();

    outcomes.push({ result, human, fields });
  };

  const answer: string | CommandResult =
    valued === undefined
      ? await readOwnAnswer(options, argv, buildEntryCommand(options.name, leaves), readRefusal)
      : buildUsageResult(
          [{ flag: valued, message: 'It takes no value. Write the flag alone.' }],
          [],
        );

  const [outcome = typeof answer === 'string' ? answer : { result: answer, human, fields: [] }] =
    outcomes;

  if (typeof outcome === 'string') {
    const text = outcome.endsWith('\n') ? outcome : `${outcome}\n`;

    options.io.writeStdout(text);

    return 0;
  }

  const formatted = formatResult(outcome.result, outcome.human, outcome.fields);

  if (formatted.stdout !== '') {
    options.io.writeStdout(formatted.stdout);
  }

  if (formatted.stderr !== '') {
    options.io.writeStderr(formatted.stderr);
  }

  return formatted.exitCode;
}

// An extra command's positionals as fields: it has no field flags, only gunshi's args.
function toPositionalFields(args: Readonly<Record<string, { type: string }>>): UsageFields {
  return Object.entries(args)
    .filter(([, schema]) => schema.type === 'positional')
    .map(([flag]) => ({ flag, positional: true }));
}

function isFormatter(value: unknown): value is (output: unknown) => string {
  return typeof value === 'function';
}

// What gunshi answers for itself: the help or the version as text, or the problems of a command
// line it refused. Its own printing is off, and it gives no text for a command that ran.
async function readOwnAnswer<TClient>(
  options: RunOptions<TClient>,
  argv: readonly string[],
  entry: Parameters<typeof cli>[1],
  onErrorCommand: (context: Readonly<CommandContext>, error: Error) => Promise<void>,
): Promise<string | CommandResult> {
  try {
    const text = await cli([...argv], entry, {
      name: options.name,
      version: options.version,
      usageSilent: true,
      renderHeader: null,
      strictPositionals: true,
      onErrorCommand,
    });

    return text ?? { kind: 'bug', message: 'The command gave no result.' };
  } catch (error) {
    return buildParseFailure(error);
  }
}

// gunshi rejects with every problem of the command line in one AggregateError.
function buildParseFailure(error: unknown): CommandResult {
  if (!(error instanceof AggregateError)) {
    return { kind: 'bug', message: error instanceof Error ? error.message : String(error) };
  }

  const problems: readonly unknown[] = error.errors;

  const messages = problems.map((problem) =>
    problem instanceof Error ? problem.message : String(problem),
  );

  return {
    kind: 'usage',
    message: messages.map((message) => (message.endsWith('.') ? message : `${message}.`)).join(' '),
  };
}
