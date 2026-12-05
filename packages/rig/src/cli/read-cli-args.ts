import { cli } from 'gunshi/bone';
import { define } from 'gunshi/definition';
import { formatParseError } from '../config/format-parse-error.ts';
import { joinValueOptions } from './join-value-options.ts';

export interface CLIArgs {
  readonly command: string;

  // Every argument after the command, flags and paths alike, which the command passes on to
  // `bun test`. An option's value joins it with `=`, so every argument without a dash is a path.
  readonly extraArgs: readonly string[];

  readonly hasIsolateOption: boolean;

  readonly hasConcurrentOption: boolean;
}

const argSchema = { command: { type: 'positional' } } as const;

// The parser reads only the command, because `bun run <script> -- --seed=1` drops the `--` before
// rig starts, so a flag meant for `bun test` arrives with nothing to mark it.
export async function readCLIArgs(argv: readonly string[]): Promise<CLIArgs | string> {
  let parsed: CLIArgs | null = null;

  const command = define({
    name: 'rig',
    args: argSchema,
    run: (ctx) => {
      if (ctx.validationError !== undefined) {
        throw ctx.validationError;
      }

      parsed = {
        command: ctx.values.command,
        extraArgs: joinValueOptions(dropFirstSeparator(argv.slice(1))),
        hasIsolateOption: false,
        hasConcurrentOption: false,
      };
    },
  });

  try {
    await cli(argv.slice(0, 1), command, { strict: true });
  } catch (error) {
    return formatParseError(error);
  }

  if (parsed === null) {
    return 'the command line could not be parsed';
  }

  const commandArgs: CLIArgs = parsed;

  return { ...commandArgs, ...(await readForwardedOptions(commandArgs.extraArgs)) };
}

function dropFirstSeparator(args: readonly string[]): readonly string[] {
  const separator = args.indexOf('--');

  return separator === -1 ? args : args.toSpliced(separator, 1);
}

const forwardedArgSchema = {
  isolate: { type: 'boolean' },
  concurrent: { type: 'boolean' },
} as const;

interface ForwardedOptions {
  readonly hasIsolateOption: boolean;

  readonly hasConcurrentOption: boolean;
}

// The forwarded arguments hold `bun test` options that rig never declares, so this parse is not
// strict, and it reads only whether an isolate or a concurrent option, in any of their forms, is
// among them.
async function readForwardedOptions(args: readonly string[]): Promise<ForwardedOptions> {
  let found: ForwardedOptions = { hasIsolateOption: false, hasConcurrentOption: false };

  const forwarded = define({
    name: 'rig',
    args: forwardedArgSchema,
    run: (ctx) => {
      found = {
        hasIsolateOption: ctx.explicit.isolate,
        hasConcurrentOption: ctx.explicit.concurrent,
      };
    },
  });

  await cli([...args], forwarded, { strict: false });

  return found;
}
