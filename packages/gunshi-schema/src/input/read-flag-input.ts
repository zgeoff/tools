import type { FlagInput, GunshiFlags, ParsedFlags } from '../types.ts';
import { buildFlagInput } from './build-flag-input.ts';
import { buildRawArgs } from './build-raw-args.ts';
import { findFlagProblem } from './find-flag-problem.ts';

export interface FlagInputDependencies {
  readTextFile: (path: string) => Promise<string>;
}

// Turns what gunshi parsed into the input, keyed by field. Each parse failure that gunshi lets
// through comes back as a usage result, for the caller to print. The only outside effect is a read
// of each `--<flag>-file`, through `readTextFile`.
export async function readFlagInput(
  flags: GunshiFlags,
  parsed: ParsedFlags,
  dependencies: FlagInputDependencies,
): Promise<FlagInput> {
  const problem = findFlagProblem(flags, parsed);

  if (problem !== undefined) {
    return { kind: 'usage', message: problem };
  }

  const rawArgs = buildRawArgs(flags.args, parsed);

  if (rawArgs.kind === 'usage') {
    return rawArgs;
  }

  const fileTexts: Record<string, string> = {};

  for (const field of flags.fields) {
    const path = field.fromFile ? rawArgs.raw[`${field.flag}-file`] : undefined;

    if (typeof path === 'string') {
      try {
        fileTexts[field.flag] = await dependencies.readTextFile(path);
      } catch {
        return {
          kind: 'usage',
          message: `Can't read the file ${path}, given to --${field.flag}-file.`,
        };
      }
    }
  }

  return buildFlagInput(flags, rawArgs.raw, fileTexts);
}
